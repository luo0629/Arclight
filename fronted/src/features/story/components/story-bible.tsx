"use client";

import {
  Archive,
  BookOpen,
  Clapperboard,
  Globe,
  Link2,
  MapPin,
  Package,
  Plus,
  RotateCcw,
  User,
} from "lucide-react";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ChoiceSelect } from "@/components/choice-select";
import { FormLabel, Notice, PagePanel } from "@/components/ui-kit";
import { api, json, message } from "@/lib/api/client";
import type { StoryEntry, StoryKind, StoryRelation } from "@/types/api";
import Dialog from "@/components/shared/app-dialog";
import ListPagination from "@/components/shared/list-pagination";
import usePagedList from "@/hooks/use-paged-list";
import AssetReferencePicker, {
  useReferenceImages,
} from "@/features/assets/components/asset-reference-picker";
import StoryLedger from "./story-ledger";

const kinds: Record<StoryKind, string> = {
  WORLD: "世界观",
  CHARACTER: "角色",
  LOCATION: "地点",
  PROP: "物品",
  SCENE: "场景",
};
const kindIcons: Record<StoryKind, typeof Globe> = {
  WORLD: Globe,
  CHARACTER: User,
  LOCATION: MapPin,
  PROP: Package,
  SCENE: Clapperboard,
};
const kindTone: Record<StoryKind, string> = {
  WORLD: "bg-primary/20 text-foreground",
  CHARACTER: "bg-sky-500/12 text-sky-900 dark:text-sky-200",
  LOCATION: "bg-emerald-500/12 text-emerald-900 dark:text-emerald-200",
  PROP: "bg-amber-500/15 text-amber-900 dark:text-amber-200",
  SCENE: "bg-violet-500/12 text-violet-900 dark:text-violet-200",
};
const links: Record<
  StoryRelation["relation"],
  { label: string; sources: StoryKind[]; targets: StoryKind[] }
> = {
  governs: {
    label: "约束",
    sources: ["WORLD"],
    targets: ["CHARACTER", "LOCATION", "PROP", "SCENE"],
  },
  located_in: {
    label: "位于",
    sources: ["CHARACTER", "PROP", "SCENE"],
    targets: ["LOCATION"],
  },
  appears_in: {
    label: "出现于",
    sources: ["CHARACTER", "PROP"],
    targets: ["SCENE"],
  },
  uses: { label: "使用", sources: ["CHARACTER", "SCENE"], targets: ["PROP"] },
};
type Props = { projectId: string; writable: boolean; owner: boolean };
export default function StoryBible({ projectId, writable, owner }: Props) {
  const path = "/projects/" + projectId + "/story-entries";
  const list = usePagedList<StoryEntry>(path);
  const [selected, setSelected] = useState<StoryEntry | null>(null);
  const [editorKey, setEditorKey] = useState(0);
  const [dirty, setDirty] = useState(false);
  const [pending, setPending] = useState<(() => void) | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [ledgerOpen, setLedgerOpen] = useState(false);
  const [filter, setFilter] = useState<"ALL" | StoryKind>("ALL");
  useEffect(() => {
    void list.reload().catch(() => {});
  }, [list.reload]);
  const visibleRows =
    filter === "ALL"
      ? list.rows
      : list.rows.filter((row) => row.kind === filter);
  function choose(row: StoryEntry | null) {
    const apply = () => {
      setSelected(row);
      setEditorKey((value) => value + 1);
      setDirty(false);
      setNotice("");
    };
    if (dirty) setPending(() => apply);
    else apply();
  }
  async function refresh() {
    if (busy) return;
    const apply = async () => {
      const rows = await list.reload();
      const latest = selected
        ? rows.find((row) => row.id === selected.id)
        : null;
      setSelected(latest ?? null);
      setEditorKey((value) => value + 1);
      setDirty(false);
    };
    if (dirty)
      setPending(() => () => {
        void apply().catch(() => {});
      });
    else await apply();
  }
  return (
    <PagePanel
      className="studio-page story-bible"
      eyebrow="写清每一个小宇宙"
      title="故事设定"
      description="世界观、角色、地点、物品与场景使用稳定标识；新编剧任务保存设定快照，修改不回写历史稿件。"
    >
      <details className="studio-disclosure">
        <summary>关于设定、资产与历史快照</summary>
        <Notice tone="info">
          可以为设定绑定已批准的视觉资产版本。相关任务运行期间无法修改设定。
        </Notice>
      </details>
      {!writable && (
        <Notice tone="info">当前项目只读，可查看设定与关联。</Notice>
      )}
      {notice && (
        <Notice tone="success" role="status">
          {notice}
        </Notice>
      )}
      <div className="studio-split">
        <aside className="studio-index" aria-label="故事设定目录">
          <div className="studio-index-heading">
            <BookOpen className="size-4" />
            <h3>设定目录</h3>
            <span>{list.rows.length}</span>
          </div>
          {writable && (
            <Button
              disabled={busy}
              className="w-full justify-center"
              onClick={() => choose(null)}
            >
              <Plus className="size-4" />
              新建设定
            </Button>
          )}
          {list.rows.length > 0 && (
            <div
              className="flex flex-wrap gap-1.5"
              role="group"
              aria-label="按类型筛选设定"
            >
              {(
                [["ALL", "全部"], ...Object.entries(kinds)] as [
                  "ALL" | StoryKind,
                  string,
                ][]
              ).map(([key, label]) => {
                const count =
                  key === "ALL"
                    ? list.rows.length
                    : list.rows.filter((row) => row.kind === key).length;
                if (key !== "ALL" && count === 0) return null;
                const active = filter === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setFilter(key)}
                    aria-pressed={active}
                    className={
                      active
                        ? "inline-flex items-center gap-1 rounded-full bg-foreground px-2.5 py-1 text-xs font-medium text-background transition"
                        : "inline-flex items-center gap-1 rounded-full bg-secondary/75 px-2.5 py-1 text-xs font-medium text-muted-foreground transition hover:bg-secondary hover:text-foreground"
                    }
                  >
                    <span>{label}</span>
                    <span className="opacity-70">{count}</span>
                  </button>
                );
              })}
            </div>
          )}
          <ScrollArea className="studio-index-scroll">
            <div className="studio-index-items">
              {list.loaded && !visibleRows.length && (
                <p className="rounded-xl border border-dashed bg-muted/20 px-3 py-5 text-center text-xs text-muted-foreground">
                  {list.rows.length
                    ? "当前分类下暂无设定"
                    : "暂无故事设定，点击上方「新建设定」开始创建"}
                </p>
              )}
              {visibleRows.map((row) => (
                <Button
                  key={row.id}
                  variant={selected?.id === row.id ? "secondary" : "ghost"}
                  aria-pressed={selected?.id === row.id}
                  disabled={busy}
                  className="h-auto w-full justify-start gap-2 rounded-xl px-2.5 py-2 whitespace-normal break-all text-left"
                  onClick={() => choose(row)}
                >
                  <span
                    className={`shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-medium ${kindTone[row.kind]}`}
                  >
                    {kinds[row.kind]}
                  </span>
                  <span className="sr-only">{" · "}</span>
                  <span className="min-w-0 flex-1 truncate font-medium">
                    {row.name}
                  </span>
                  {row.archived ? (
                    <span className="shrink-0 text-[11px] text-muted-foreground">
                      （已归档）
                    </span>
                  ) : null}
                </Button>
              ))}
            </div>
          </ScrollArea>
          <fieldset disabled={busy}>
            <ListPagination
              {...list}
              loading={busy || list.loading}
              reload={refresh}
              label="故事设定"
              count={list.rows.length}
            />
          </fieldset>
        </aside>
        <StoryEntryEditor
          key={editorKey}
          entry={selected}
          projectId={projectId}
          entries={list.rows}
          path={path}
          writable={writable}
          onDirty={setDirty}
          onBusy={setBusy}
          onSaved={async (row) => {
            setSelected(row);
            setDirty(false);
            setNotice("故事设定已保存");
            list.update(row);
            try {
              await list.reload();
            } catch {
              /* The mutation succeeded; list retry must never replay POST. */
            }
            setEditorKey((value) => value + 1);
          }}
        />
      </div>
      <details
        className="studio-disclosure"
        onToggle={(event) => setLedgerOpen(event.currentTarget.open)}
      >
        <summary>剧情事件与状态账本</summary>
        {ledgerOpen && (
          <StoryLedger
            key={projectId}
            projectId={projectId}
            owner={owner}
            writable={writable}
          />
        )}
      </details>
      {pending && (
        <Dialog
          labelledBy="story-discard-title"
          busy={busy}
          onDismiss={() => setPending(null)}
        >
          <h2 id="story-discard-title">放弃未保存的设定？</h2>
          <p>继续会丢弃当前表单修改；保存失败的草稿也不会自动提交。</p>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setPending(null)}>
              继续编辑
            </Button>
            <Button
              onClick={() => {
                pending();
                setPending(null);
              }}
            >
              放弃修改并继续
            </Button>
          </div>
        </Dialog>
      )}
    </PagePanel>
  );
}
function StoryEntryEditor({
  entry,
  projectId,
  entries,
  path,
  writable,
  onDirty,
  onBusy,
  onSaved,
}: {
  entry: StoryEntry | null;
  projectId: string;
  entries: StoryEntry[];
  path: string;
  writable: boolean;
  onDirty: (dirty: boolean) => void;
  onBusy: (busy: boolean) => void;
  onSaved: (row: StoryEntry) => Promise<void>;
}) {
  const [kind, setKind] = useState<StoryKind>(entry?.kind ?? "WORLD");
  const [name, setName] = useState(entry?.name ?? "");
  const [description, setDescription] = useState(entry?.description ?? "");
  const [rules, setRules] = useState(entry?.rules.join("\n") ?? "");
  const [aliases, setAliases] = useState(entry?.aliases?.join("\n") ?? "");
  const [relations, setRelations] = useState<StoryRelation[]>(
    entry?.relations ?? [],
  );
  const [asset, setAsset] = useState(entry?.asset ?? null);
  const showAsset =
    kind === "CHARACTER" || kind === "PROP" || kind === "SCENE" || !!asset;
  const references = useReferenceImages(projectId, showAsset);
  const [relation, setRelation] = useState<StoryRelation["relation"]>(
    entry && entry.kind !== "WORLD" && entry.kind !== "LOCATION"
      ? "located_in"
      : "governs",
  );
  const [target, setTarget] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);
  const readonly = !writable || !!entry?.archived;
  async function mutate(body: unknown, method: "POST" | "PUT" | "PATCH") {
    if (submitting.current || !writable) return;
    submitting.current = true;
    setBusy(true);
    onBusy(true);
    setError("");
    try {
      const row = await api<StoryEntry>(
        path + (entry ? "/" + entry.id : ""),
        json(method, body),
      );
      await onSaved(row);
    } catch (error) {
      setError(message(error));
    } finally {
      submitting.current = false;
      setBusy(false);
      onBusy(false);
    }
  }
  function save(event: FormEvent) {
    event.preventDefault();
    if (readonly) return;
    const parsedRules = rules
      .split("\n")
      .map((rule) => rule.trim())
      .filter(Boolean);
    if (
      parsedRules.length > 10 ||
      parsedRules.some((rule) => rule.length > 500)
    ) {
      setError("规则最多 10 条，每条最多 500 字符");
      return;
    }
    void mutate(
      {
        kind,
        name,
        description,
        aliases:
          kind === "CHARACTER"
            ? aliases
                .split("\n")
                .map((value) => value.trim())
                .filter(Boolean)
            : [],
        rules: parsedRules,
        relations,
        asset,
        ...(entry ? { expected_revision: entry.revision } : {}),
      },
      entry ? "PUT" : "POST",
    );
  }
  const choices = entries.filter(
    (row) =>
      !row.archived &&
      row.id !== entry?.id &&
      links[relation].targets.includes(row.kind),
  );
  const KindIcon = kindIcons[kind];
  return (
    <section
      aria-label="故事设定编辑"
      className="studio-detail flex min-w-0 flex-col gap-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-4">
        <div className="flex min-w-0 items-center gap-3">
          <span
            className={`grid size-10 shrink-0 place-items-center rounded-xl ${kindTone[kind]}`}
            aria-hidden="true"
          >
            <KindIcon className="size-4" />
          </span>
          <div className="flex min-w-0 flex-col gap-0.5">
            <h2 className="truncate text-lg font-semibold tracking-tight">
              {entry ? entry.name + " · 修订 " + entry.revision : "新建设定"}
            </h2>
            <p className="text-xs text-muted-foreground">
              {kinds[kind]}
              {entry
                ? " · 保存后递增修订号，不回写已生成的历史稿件"
                : " · 填写基础设定与世界规则"}
            </p>
          </div>
        </div>
        {entry?.archived && (
          <span className="inline-flex items-center gap-1 rounded-full bg-secondary px-3 py-1 text-xs font-medium text-muted-foreground">
            <Archive className="size-3.5" />
            已归档
          </span>
        )}
      </div>
      {error && (
        <Notice tone="error" role="alert">
          {error}
        </Notice>
      )}
      <form
        onSubmit={save}
        onChange={() => onDirty(true)}
        className="flex min-w-0 flex-col gap-5"
      >
        <fieldset
          disabled={busy || readonly}
          className="flex min-w-0 flex-col gap-5"
        >
          <div className="grid min-w-0 gap-4 sm:grid-cols-[180px_minmax(0,1fr)]">
            <FormLabel>
              设定类型
              <ChoiceSelect
                aria-label="设定类型"
                value={kind}
                disabled={!!entry || busy || readonly}
                options={Object.entries(kinds).map(([value, label]) => ({
                  value,
                  label,
                }))}
                onValueChange={(value) => {
                  setKind(value as StoryKind);
                  setRelations([]);
                  setAsset(null);
                  setRelation(
                    value === "WORLD"
                      ? "governs"
                      : value === "LOCATION"
                        ? "governs"
                        : "located_in",
                  );
                  setTarget("");
                  onDirty(true);
                }}
              />
            </FormLabel>
            <FormLabel>
              设定名称
              <Input
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="例如：旧书店、林小雨、雨夜法则"
                required
                maxLength={100}
              />
            </FormLabel>
          </div>
          {kind === "CHARACTER" && (
            <FormLabel>
              角色别名（每行一个，最多 10 个）
              <Textarea
                aria-label="角色别名（每行一个，最多 10 个）"
                rows={2}
                value={aliases}
                onChange={(event) => setAliases(event.target.value)}
                placeholder="例如：小雨、雨姐。名称和别名不能与其他角色重复。"
              />
            </FormLabel>
          )}
          <div className="grid min-w-0 gap-4 lg:grid-cols-2">
            <FormLabel>
              设定说明
              <Textarea
                aria-label="设定说明"
                rows={4}
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                placeholder="描述外貌特征、空间氛围、物品来历或核心背景"
                maxLength={2000}
              />
            </FormLabel>
            <FormLabel>
              规则（每行一条，最多 10 条）
              <Textarea
                aria-label="规则（每行一条，最多 10 条）"
                rows={4}
                value={rules}
                onChange={(event) => setRules(event.target.value)}
                placeholder="每行写一条创作硬约束，例如：不能飞行、雨夜不离身"
                maxLength={5009}
              />
            </FormLabel>
          </div>
          <fieldset className="studio-form-section flex min-w-0 flex-col gap-3 rounded-2xl border bg-background/60 p-4">
            <legend className="flex items-center gap-1.5 px-1 text-sm font-semibold">
              <Link2 className="size-3.5 text-muted-foreground" />
              稳定关联
            </legend>
            {relations.length > 0 && (
              <div className="flex flex-col gap-2">
                {relations.map((link, index) => (
                  <div
                    className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-xl border bg-card/85 px-3 py-2 text-sm"
                    key={link.relation + link.target_id}
                  >
                    <span className="flex min-w-0 items-center gap-2 break-all">
                      <span className="shrink-0 rounded-full bg-secondary px-2 py-0.5 text-xs font-medium text-secondary-foreground">
                        {links[link.relation].label}
                      </span>
                      <span className="sr-only">：</span>
                      <span className="min-w-0 font-medium">
                        {entries.find((row) => row.id === link.target_id)
                          ?.name ?? "设定暂不可见"}
                      </span>
                    </span>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setRelations(relations.filter((_, i) => i !== index));
                        onDirty(true);
                      }}
                    >
                      移除关联 {index + 1}
                    </Button>
                  </div>
                ))}
              </div>
            )}
            {kind !== "LOCATION" && (
              <div className="grid min-w-0 gap-2.5 sm:grid-cols-[132px_minmax(0,1fr)_auto] sm:items-end">
                <ChoiceSelect
                  aria-label="关联类型"
                  disabled={busy || readonly}
                  value={relation}
                  options={Object.entries(links)
                    .filter(([, value]) => value.sources.includes(kind))
                    .map(([value, info]) => ({ value, label: info.label }))}
                  onValueChange={(value) => {
                    setRelation(value as StoryRelation["relation"]);
                    setTarget("");
                  }}
                />
                <ChoiceSelect
                  aria-label="关联目标"
                  disabled={busy || readonly}
                  value={target}
                  placeholder="选择已加载的活动设定"
                  options={choices.map((row) => ({
                    value: row.id,
                    label: kinds[row.kind] + " · " + row.name,
                  }))}
                  onValueChange={setTarget}
                />
                <Button
                  type="button"
                  variant="outline"
                  disabled={
                    !target ||
                    relations.length >= 20 ||
                    relations.some(
                      (link) =>
                        link.relation === relation && link.target_id === target,
                    )
                  }
                  onClick={() => {
                    setRelations([
                      ...relations,
                      { relation, target_id: target },
                    ]);
                    setTarget("");
                    onDirty(true);
                  }}
                >
                  添加关联
                </Button>
              </div>
            )}
            <p className="text-xs leading-relaxed text-muted-foreground">
              选择器只显示目录已加载的设定；可继续加载后再选择。归档被引用项前须先解除关联。
            </p>
          </fieldset>
          {showAsset && (
            <fieldset className="studio-form-section grid min-w-0 gap-3 rounded-2xl border bg-background/60 p-4">
              <legend className="px-1 text-sm font-semibold">
                正式资产引用（可选）
              </legend>
              <AssetReferencePicker
                label="关联资产版本"
                kind={kind}
                rows={references.rows}
                value={asset}
                optional
                disabled={busy || readonly}
                onChange={(value) => {
                  setAsset(value);
                  onDirty(true);
                }}
              />
              {!readonly &&
                (references.loading ||
                  references.error ||
                  references.hasMore) && (
                  <ListPagination
                    label="可关联资产"
                    count={references.rows.length}
                    {...references}
                  />
                )}
            </fieldset>
          )}
        </fieldset>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
          <Button disabled={busy || readonly} type="submit">
            {busy ? "保存中…" : "保存故事设定"}
          </Button>
          {entry && writable && (
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() =>
                void mutate(
                  {
                    expected_revision: entry.revision,
                    archived: !entry.archived,
                  },
                  "PATCH",
                )
              }
            >
              {entry.archived ? (
                <RotateCcw className="size-3.5" />
              ) : (
                <Archive className="size-3.5" />
              )}
              {entry.archived ? "恢复故事设定" : "归档故事设定"}
            </Button>
          )}
        </div>
      </form>
    </section>
  );
}
