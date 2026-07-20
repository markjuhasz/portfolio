"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

type ApiGroup = {
  id: string;
  name: string;
  description?: string | null;
  color?: string | null;
  sortOrder: number;
};

type ApiMembership = {
  codeId: string;
  groupId: string;
  code: { id: string; label: string };
};

type CodeOption = { id: string; label: string; codebookName: string };

/** Persisted group uses serverId; new group uses clientKey until first save */
type GroupRow = {
  serverId?: string;
  clientKey?: string;
  name: string;
  description: string | null;
  color: string | null;
  sortOrder: number;
};

type MembershipRow = {
  codeId: string;
  groupId?: string;
  groupClientKey?: string;
  codeLabel: string;
};

function rowKey(g: GroupRow): string {
  return g.serverId ?? g.clientKey ?? "";
}

/** Parent/child group link; keys are always `rowKey(group)` (server id or client key). */
type HierarchyEdgeRow = { parentKey: string; childKey: string };

type Props = { projectId: string };

export function CodeGroupsManager({ projectId }: Props) {
  const [groups, setGroups] = useState<GroupRow[]>([]);
  const [memberships, setMemberships] = useState<MembershipRow[]>([]);
  const [hierarchyEdges, setHierarchyEdges] = useState<HierarchyEdgeRow[]>([]);
  const [edgeParentKey, setEdgeParentKey] = useState<string>("");
  const [edgeChildKey, setEdgeChildKey] = useState<string>("");
  const [codeOptions, setCodeOptions] = useState<CodeOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const graphUrl = `/api/v1/projects/${projectId}/codes/graph`;
  const codebooksUrl = `/api/v1/projects/${projectId}/codebooks`;

  const load = useCallback(async () => {
    setLoading(true);
    setErr(null);
    try {
      const [gRes, cbRes] = await Promise.all([fetch(graphUrl), fetch(codebooksUrl)]);
      if (!gRes.ok) throw new Error(`Graph HTTP ${gRes.status}`);
      if (!cbRes.ok) throw new Error(`Codebooks HTTP ${cbRes.status}`);
      const g = (await gRes.json()) as {
        groups?: ApiGroup[];
        memberships?: ApiMembership[];
        edges?: Array<{ parentGroupId: string; childGroupId: string }>;
      };
      const cb = (await cbRes.json()) as {
        codebooks?: Array<{ name: string; codes: { id: string; label: string }[] }>;
      };
      setGroups(
        (Array.isArray(g.groups) ? g.groups : []).map(x => ({
          serverId: x.id,
          name: x.name,
          description: x.description ?? null,
          color: x.color ?? null,
          sortOrder: x.sortOrder
        }))
      );
      setMemberships(
        (Array.isArray(g.memberships) ? g.memberships : []).map(m => ({
          codeId: m.codeId,
          groupId: m.groupId,
          codeLabel: m.code.label
        }))
      );
      setHierarchyEdges(
        (Array.isArray(g.edges) ? g.edges : []).map(e => ({
          parentKey: e.parentGroupId,
          childKey: e.childGroupId
        }))
      );
      const opts: CodeOption[] = [];
      for (const book of cb.codebooks ?? []) {
        for (const c of book.codes ?? []) {
          opts.push({ id: c.id, label: c.label, codebookName: book.name });
        }
      }
      setCodeOptions(opts.sort((a, b) => a.label.localeCompare(b.label)));
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [graphUrl, codebooksUrl]);

  useEffect(() => {
    void load();
  }, [load]);

  const membershipSet = useMemo(() => {
    const s = new Set<string>();
    for (const m of memberships) {
      const gk = m.groupId ?? m.groupClientKey ?? "";
      s.add(`${gk}:${m.codeId}`);
    }
    return s;
  }, [memberships]);

  function toggleMembership(g: GroupRow, codeId: string) {
    const gk = rowKey(g);
    const key = `${gk}:${codeId}`;
    if (membershipSet.has(key)) {
      setMemberships(prev =>
        prev.filter(m => {
          const mg = m.groupId ?? m.groupClientKey ?? "";
          return !(mg === gk && m.codeId === codeId);
        })
      );
    } else {
      const opt = codeOptions.find(c => c.id === codeId);
      const row: MembershipRow = {
        codeId,
        codeLabel: opt?.label ?? codeId.slice(0, 8),
        ...(g.serverId ? { groupId: g.serverId } : { groupClientKey: g.clientKey! })
      };
      setMemberships(prev => [...prev, row]);
    }
  }

  function addGroup() {
    setGroups(prev => [
      ...prev,
      {
        clientKey: `ck-${crypto.randomUUID()}`,
        name: "New group",
        description: null,
        color: null,
        sortOrder: prev.length
      }
    ]);
  }

  function updateGroup(key: string, patch: Partial<Pick<GroupRow, "name" | "description" | "color" | "sortOrder">>) {
    setGroups(prev => prev.map(g => (rowKey(g) === key ? { ...g, ...patch } : g)));
  }

  function removeGroup(key: string) {
    setGroups(prev => prev.filter(g => rowKey(g) !== key));
    setMemberships(prev =>
      prev.filter(m => {
        const gk = m.groupId ?? m.groupClientKey ?? "";
        return gk !== key;
      })
    );
    setHierarchyEdges(prev =>
      prev.filter(e => e.parentKey !== key && e.childKey !== key)
    );
  }

  function edgesToPayload(gs: GroupRow[], edges: HierarchyEdgeRow[]) {
    return edges
      .map(e => {
        const pg = gs.find(x => rowKey(x) === e.parentKey);
        const cg = gs.find(x => rowKey(x) === e.childKey);
        if (!pg || !cg || e.parentKey === e.childKey) return null;
        const out: {
          parentGroupId?: string;
          childGroupId?: string;
          parentClientKey?: string;
          childClientKey?: string;
        } = {};
        if (pg.serverId) out.parentGroupId = pg.serverId;
        else if (pg.clientKey) out.parentClientKey = pg.clientKey;
        if (cg.serverId) out.childGroupId = cg.serverId;
        else if (cg.clientKey) out.childClientKey = cg.clientKey;
        if (
          !(out.parentGroupId || out.parentClientKey) ||
          !(out.childGroupId || out.childClientKey)
        ) {
          return null;
        }
        return out;
      })
      .filter((x): x is NonNullable<typeof x> => x != null);
  }

  function addHierarchyEdge() {
    if (!edgeParentKey || !edgeChildKey || edgeParentKey === edgeChildKey) {
      setErr("Choose two different groups for parent and child.");
      return;
    }
    const dup = hierarchyEdges.some(
      e => e.parentKey === edgeParentKey && e.childKey === edgeChildKey
    );
    if (dup) {
      setErr("That parent → child link already exists.");
      return;
    }
    setErr(null);
    setHierarchyEdges(prev => [...prev, { parentKey: edgeParentKey, childKey: edgeChildKey }]);
  }

  async function save() {
    setSaving(true);
    setErr(null);
    try {
      const payload = {
        groups: groups.map((g, i) => ({
          ...(g.serverId ? { id: g.serverId } : {}),
          ...(g.clientKey ? { clientKey: g.clientKey } : {}),
          name: g.name.trim() || `Group ${i + 1}`,
          description: g.description ?? null,
          color: g.color ?? null,
          sortOrder: typeof g.sortOrder === "number" ? g.sortOrder : i
        })),
        memberships: memberships.map(m => ({
          codeId: m.codeId,
          ...(m.groupId ? { groupId: m.groupId } : {}),
          ...(m.groupClientKey ? { groupClientKey: m.groupClientKey } : {})
        })),
        edges: edgesToPayload(groups, hierarchyEdges)
      };
      const res = await fetch(graphUrl, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error((data as { error?: string }).error || `HTTP ${res.status}`);
      }
      const next = data as {
        groups?: ApiGroup[];
        memberships?: ApiMembership[];
        edges?: Array<{ parentGroupId: string; childGroupId: string }>;
      };
      setGroups(
        (Array.isArray(next.groups) ? next.groups : []).map(x => ({
          serverId: x.id,
          name: x.name,
          description: x.description ?? null,
          color: x.color ?? null,
          sortOrder: x.sortOrder
        }))
      );
      setMemberships(
        (Array.isArray(next.memberships) ? next.memberships : []).map(m => ({
          codeId: m.codeId,
          groupId: m.groupId,
          codeLabel: m.code.label
        }))
      );
      if (Array.isArray(next.edges)) {
        setHierarchyEdges(
          next.edges.map(e => ({
            parentKey: e.parentGroupId,
            childKey: e.childGroupId
          }))
        );
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return <p className="text-sm text-muted-foreground">Loading code groups…</p>;
  }

  return (
    <div className="space-y-8">
      {err ? <p className="text-sm text-red-400">{err}</p> : null}

      <p className="text-sm text-muted-foreground">
        A <strong className="font-medium text-foreground/90">code group</strong> is a theme bucket: name the group (e.g.{" "}
        <span className="text-foreground/90">Pricing</span>) and tick which{" "}
        <strong className="font-medium text-foreground/90">codebook codes</strong> belong in it. The same code can sit in several groups.
        Use <strong className="font-medium text-foreground/90">group families</strong> below to express parent → child group structure
        (ATLAS-style hierarchy between groups, not between individual codes). Save applies memberships and hierarchy for this project.
      </p>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={addGroup}
          className="rounded-md border border-border/55 bg-muted px-3 py-1.5 text-xs text-foreground hover:bg-muted"
        >
          Add group
        </button>
        <button
          type="button"
          onClick={() => void save()}
          disabled={saving}
          className="rounded-md border border-emerald-700/70 bg-emerald-950/40 px-3 py-1.5 text-xs text-tertiary hover:bg-emerald-900/30 disabled:opacity-50"
        >
          {saving ? "Saving…" : "Save"}
        </button>
        <button
          type="button"
          onClick={() => void load()}
          className="rounded-md border border-border/50 px-3 py-1.5 text-xs text-muted-foreground hover:bg-muted"
        >
          Reload
        </button>
      </div>

      {codeOptions.length === 0 ? (
        <p className="text-sm text-amber-200/80">
          No codes found. Create a codebook and codes first, then assign them to groups here.
        </p>
      ) : null}

      <section className="space-y-3 rounded-md border border-border/40 bg-card/20 p-4">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Group families (hierarchy)
        </h2>
        <p className="text-[11px] text-muted-foreground">
          Links are directional: <span className="text-foreground/80">parent</span> contains or subsumes{" "}
          <span className="text-foreground/80">child</span> groups for navigation and reporting. Cycles are rejected by the server when
          possible; avoid linking a group to itself.
        </p>
        {groups.length < 2 ? (
          <p className="text-sm text-muted-foreground">Add at least two groups to define a hierarchy.</p>
        ) : (
          <div className="flex flex-wrap items-end gap-2">
            <label className="flex min-w-[10rem] flex-col gap-1 text-[11px] text-muted-foreground">
              Parent group
              <select
                className="rounded border border-border/50 bg-card px-2 py-1.5 text-sm text-foreground"
                value={edgeParentKey}
                onChange={e => setEdgeParentKey(e.target.value)}
              >
                <option value="">Select…</option>
                {groups.map(g => (
                  <option key={rowKey(g)} value={rowKey(g)}>
                    {g.name}
                  </option>
                ))}
              </select>
            </label>
            <span className="pb-2 text-muted-foreground">→</span>
            <label className="flex min-w-[10rem] flex-col gap-1 text-[11px] text-muted-foreground">
              Child group
              <select
                className="rounded border border-border/50 bg-card px-2 py-1.5 text-sm text-foreground"
                value={edgeChildKey}
                onChange={e => setEdgeChildKey(e.target.value)}
              >
                <option value="">Select…</option>
                {groups.map(g => (
                  <option key={rowKey(g)} value={rowKey(g)}>
                    {g.name}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              onClick={addHierarchyEdge}
              className="rounded-md border border-border/55 bg-muted px-3 py-1.5 text-xs text-foreground hover:bg-muted/80"
            >
              Add link
            </button>
          </div>
        )}
        {hierarchyEdges.length > 0 ? (
          <ul className="space-y-1 text-sm text-foreground/90">
            {hierarchyEdges.map((e, i) => {
              const pn = groups.find(g => rowKey(g) === e.parentKey)?.name ?? e.parentKey;
              const cn = groups.find(g => rowKey(g) === e.childKey)?.name ?? e.childKey;
              return (
                <li
                  key={`${e.parentKey}-${e.childKey}-${i}`}
                  className="flex flex-wrap items-center justify-between gap-2 rounded border border-border/30 bg-background/40 px-2 py-1.5"
                >
                  <span>
                    <span className="font-medium">{pn}</span>
                    <span className="mx-2 text-muted-foreground">→</span>
                    <span className="font-medium">{cn}</span>
                  </span>
                  <button
                    type="button"
                    className="text-[11px] text-rose-300 hover:underline"
                    onClick={() => setHierarchyEdges(prev => prev.filter((_, j) => j !== i))}
                  >
                    Remove
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-xs text-muted-foreground">No group hierarchy links yet.</p>
        )}
      </section>

      <section className="space-y-4">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Groups and member codes
        </h2>
        {groups.length === 0 ? (
          <p className="text-sm text-muted-foreground">No groups yet. Add one to start.</p>
        ) : (
          <ul className="space-y-4">
            {groups.map(g => {
              const key = rowKey(g);
              return (
                <li
                  key={key}
                  className="rounded-md border border-border/40 bg-background/50 p-3"
                >
                  <div className="mb-2 flex flex-wrap items-end gap-2">
                    <label className="flex min-w-[12rem] flex-1 flex-col gap-1 text-[11px] text-muted-foreground">
                      Group name
                      <input
                        value={g.name}
                        onChange={e => updateGroup(key, { name: e.target.value })}
                        className="rounded border border-border/50 bg-card px-2 py-1 text-sm text-foreground"
                      />
                    </label>
                    <label className="flex min-w-[8rem] flex-col gap-1 text-[11px] text-muted-foreground">
                      Sort
                      <input
                        type="number"
                        value={g.sortOrder}
                        onChange={e =>
                          updateGroup(key, { sortOrder: Number.parseInt(e.target.value, 10) || 0 })
                        }
                        className="rounded border border-border/50 bg-card px-2 py-1 text-sm text-foreground"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => removeGroup(key)}
                      className="rounded border border-rose-800/60 px-2 py-1 text-[11px] text-rose-300 hover:bg-rose-950/30"
                    >
                      Remove group
                    </button>
                  </div>
                  <label className="mb-2 flex flex-col gap-1 text-[11px] text-muted-foreground">
                    Description
                    <input
                      value={g.description ?? ""}
                      onChange={e => updateGroup(key, { description: e.target.value || null })}
                      className="rounded border border-border/50 bg-card px-2 py-1 text-sm text-foreground"
                    />
                  </label>
                  <p className="mb-1 text-[10px] font-medium uppercase text-muted-foreground">
                    Codes in this group
                  </p>
                  <div className="max-h-40 overflow-y-auto rounded border border-border/30 p-2">
                    <ul className="grid gap-1 sm:grid-cols-2 lg:grid-cols-3">
                      {codeOptions.map(c => (
                        <li key={`${key}-${c.id}`}>
                          <label className="flex cursor-pointer items-center gap-2 text-xs text-foreground/90">
                            <input
                              type="checkbox"
                              checked={membershipSet.has(`${key}:${c.id}`)}
                              onChange={() => toggleMembership(g, c.id)}
                            />
                            <span className="truncate" title={c.codebookName}>
                              {c.label}
                            </span>
                            <span className="truncate text-[10px] text-muted-foreground">{c.codebookName}</span>
                          </label>
                        </li>
                      ))}
                    </ul>
                  </div>
                  {g.serverId ? (
                    <p className="mt-2 font-mono text-[10px] text-muted-foreground">id {g.serverId}</p>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
