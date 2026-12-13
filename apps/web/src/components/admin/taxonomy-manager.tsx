"use client";

import tx from "@locale/components/admin/taxonomy-manager";
import { Button } from "@inkframe/ui";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { deleteCategory, deleteTag, saveCategory, saveTag } from "@/server/actions/taxonomy";

type Cat = { id: number; name: string; slug: string; parentId: number | null; description: string | null; sort: number; count: number };
type Tg = { id: number; name: string; slug: string; count: number };

export function TaxonomyManager({ cats, tags }: { cats: Cat[]; tags: Tg[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  const [edit, setEdit] = useState<Partial<Cat> | null>(null);
  const [tagName, setTagName] = useState("");
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>) =>
    start(async () => {
      setErr(null);
      const r = await fn();
      if (!r.ok) setErr(r.error ?? tx.failed);
      else {
        setEdit(null);
        router.refresh();
      }
    });

  const rows: { c: Cat; depth: number }[] = [];
  const walk = (parent: number | null, depth: number) => {
    for (const c of cats.filter((x) => x.parentId === parent).sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name))) {
      rows.push({ c, depth });
      if (depth < 8) walk(c.id, depth + 1);
    }
  };
  walk(null, 0);

  return (
    <div className="two">
      <section>
        <h2>{tx.categoriesTree}</h2>
        {err ? <div className="err">{err}</div> : null}
        <table className="tbl">
          <thead><tr><th>{tx.name}</th><th>{tx.slug}</th><th>{tx.posts}</th><th /></tr></thead>
          <tbody>
            {rows.map(({ c, depth }) => (
              <tr key={c.id}>
                <td style={{ paddingLeft: 12 + depth * 20 }}>{depth ? "└ " : ""}<b>{c.name}</b></td>
                <td className="mono">{c.slug}</td>
                <td className="mono">{c.count}</td>
                <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                  <button className="lnk" onClick={() => setEdit(c)}>{tx.edit}</button>{" "}
                  <button className="lnk" onClick={() => confirm(tx.deleteCategoryItsPosts(c.name)) && run(() => deleteCategory(c.id))}>{tx.delete}</button>
                </td>
              </tr>
            ))}
            {!rows.length ? <tr><td colSpan={4} className="muted">{tx.noCategoriesYet}</td></tr> : null}
          </tbody>
        </table>
        <div className="box" style={{ padding: 16, marginTop: 20 }}>
          <b>{edit?.id ? tx.edit2(edit.name) : tx.newCategory}</b>
          <form
            key={edit?.id ?? "new"}
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              run(() =>
                saveCategory({
                  id: edit?.id,
                  name: String(f.get("name")),
                  slug: String(f.get("slug") || ""),
                  parentId: f.get("parentId") ? Number(f.get("parentId")) : null,
                  description: String(f.get("description") || ""),
                  sort: Number(f.get("sort") || 0),
                }),
              );
            }}
          >
            <label className="lbl">{tx.name}</label>
            <input className="input" name="name" required defaultValue={edit?.name ?? ""} />
            <label className="lbl">{tx.slugUrl}</label>
            <input className="input" name="slug" defaultValue={edit?.slug ?? ""} placeholder={tx.leaveEmptyGenerate} />
            <label className="lbl">{tx.parentCategory}</label>
            <select className="select" name="parentId" defaultValue={edit?.parentId ?? ""}>
              <option value="">{tx.noneTopLevel}</option>
              {cats.filter((c) => c.id !== edit?.id).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <label className="lbl">{tx.description}</label>
            <input className="input" name="description" defaultValue={edit?.description ?? ""} />
            <label className="lbl">{tx.order}</label>
            <input className="input" name="sort" type="number" defaultValue={edit?.sort ?? 0} />
            <div style={{ display: "flex", gap: 10, marginTop: 14 }}>
              <Button primary small disabled={pending} type="submit">{tx.save}</Button>
              {edit ? <Button small ghost type="button" onClick={() => setEdit(null)}>{tx.cancel}</Button> : null}
            </div>
          </form>
        </div>
      </section>
      <section>
        <h2>{tx.tags}</h2>
        <form
          className="filters"
          onSubmit={(e) => {
            e.preventDefault();
            if (tagName.trim()) run(async () => { const r = await saveTag({ name: tagName }); if (r.ok) setTagName(""); return r; });
          }}
        >
          <input className="input" value={tagName} onChange={(e) => setTagName(e.target.value)} placeholder={tx.newTagName} style={{ width: 220 }} />
          <Button small type="submit" disabled={pending}>{tx.add}</Button>
        </form>
        <table className="tbl">
          <thead><tr><th>{tx.tags}</th><th>{tx.slug}</th><th>{tx.posts}</th><th /></tr></thead>
          <tbody>
            {tags.map((tg) => (
              <tr key={tg.id}>
                <td><span className="tag">{tg.name}</span></td>
                <td className="mono">{tg.slug}</td>
                <td className="mono">{tg.count}</td>
                <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                  <button className="lnk" onClick={() => { const n = prompt(tx.renameTag, tg.name); if (n) run(() => saveTag({ id: tg.id, name: n, slug: tg.slug })); }}>{tx.rename}</button>{" "}
                  <button className="lnk" onClick={() => confirm(tx.deleteTagRestorableFrom(tg.name)) && run(() => deleteTag(tg.id))}>{tx.delete}</button>
                </td>
              </tr>
            ))}
            {!tags.length ? <tr><td colSpan={4} className="muted">{tx.noTagsYet}</td></tr> : null}
          </tbody>
        </table>
      </section>
    </div>
  );
}
