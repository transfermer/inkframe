"use client";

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
      if (!r.ok) setErr(r.error ?? "失敗");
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
        <h2>分類（樹狀）</h2>
        {err ? <div className="err">{err}</div> : null}
        <table className="tbl">
          <thead><tr><th>名稱</th><th>代稱</th><th>文章</th><th /></tr></thead>
          <tbody>
            {rows.map(({ c, depth }) => (
              <tr key={c.id}>
                <td style={{ paddingLeft: 12 + depth * 20 }}>{depth ? "└ " : ""}<b>{c.name}</b></td>
                <td className="mono">{c.slug}</td>
                <td className="mono">{c.count}</td>
                <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                  <button className="lnk" onClick={() => setEdit(c)}>編輯</button>{" "}
                  <button className="lnk" onClick={() => confirm(`刪除分類「${c.name}」？文章會變成未分類（可從回收桶還原）。`) && run(() => deleteCategory(c.id))}>刪除</button>
                </td>
              </tr>
            ))}
            {!rows.length ? <tr><td colSpan={4} className="muted">尚無分類</td></tr> : null}
          </tbody>
        </table>
        <div className="box" style={{ padding: 16, marginTop: 20 }}>
          <b>{edit?.id ? `編輯：${edit.name}` : "新增分類"}</b>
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
            <label className="lbl">名稱</label>
            <input className="input" name="name" required defaultValue={edit?.name ?? ""} />
            <label className="lbl">代稱（網址）</label>
            <input className="input" name="slug" defaultValue={edit?.slug ?? ""} placeholder="留空自動產生" />
            <label className="lbl">上層分類</label>
            <select className="select" name="parentId" defaultValue={edit?.parentId ?? ""}>
              <option value="">（無，頂層）</option>
              {cats.filter((c) => c.id !== edit?.id).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <label className="lbl">描述</label>
            <input className="input" name="description" defaultValue={edit?.description ?? ""} />
            <label className="lbl">排序</label>
            <input className="input" name="sort" type="number" defaultValue={edit?.sort ?? 0} />
            <div style={{ display: "flex", gap: 10, marginTop: 14 }}>
              <Button primary small disabled={pending} type="submit">儲存</Button>
              {edit ? <Button small ghost type="button" onClick={() => setEdit(null)}>取消</Button> : null}
            </div>
          </form>
        </div>
      </section>
      <section>
        <h2>標籤</h2>
        <form
          className="filters"
          onSubmit={(e) => {
            e.preventDefault();
            if (tagName.trim()) run(async () => { const r = await saveTag({ name: tagName }); if (r.ok) setTagName(""); return r; });
          }}
        >
          <input className="input" value={tagName} onChange={(e) => setTagName(e.target.value)} placeholder="新標籤名稱" style={{ width: 220 }} />
          <Button small type="submit" disabled={pending}>+ 新增</Button>
        </form>
        <table className="tbl">
          <thead><tr><th>標籤</th><th>代稱</th><th>文章</th><th /></tr></thead>
          <tbody>
            {tags.map((tg) => (
              <tr key={tg.id}>
                <td><span className="tag">{tg.name}</span></td>
                <td className="mono">{tg.slug}</td>
                <td className="mono">{tg.count}</td>
                <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                  <button className="lnk" onClick={() => { const n = prompt("重新命名標籤", tg.name); if (n) run(() => saveTag({ id: tg.id, name: n, slug: tg.slug })); }}>改名</button>{" "}
                  <button className="lnk" onClick={() => confirm(`刪除標籤「${tg.name}」？（可從回收桶還原）`) && run(() => deleteTag(tg.id))}>刪除</button>
                </td>
              </tr>
            ))}
            {!tags.length ? <tr><td colSpan={4} className="muted">尚無標籤</td></tr> : null}
          </tbody>
        </table>
      </section>
    </div>
  );
}
