"use client";

import {
  CheckCircle2,
  Clock,
  Layers,
  ListOrdered,
  PenLine,
  Plus,
  Sparkles,
  Trash2,
} from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useSearchParams } from "next/navigation";
import { isResourceId } from "@/lib/routes";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Field, FieldLabel } from "@/components/ui/field";
import { ChoiceSelect } from "@/components/choice-select";
import { Notice, PagePanel, StatusBadge } from "@/components/ui-kit";
import { api, json, message } from "@/lib/api/client";
import { formatLocalTime } from "@/lib/status";
import type { Episode, Run } from "@/types/api";
import { useSessionDraft } from "@/providers/draft-provider";
import usePagedList from "@/hooks/use-paged-list";
import ListPagination from "@/components/shared/list-pagination";
import ImpactButton from "@/features/dependencies/components/impact-button";
import NarrativeInputs from "@/features/editor/components/narrative-inputs";
import CreationOptionsFields, {
  creationPayload,
  initialCreationOptions,
  validCreationOptions,
} from "@/features/editor/components/creation-options";

import SeriesPlanEditor from "./series-plan-editor";
import {
  emptySeriesPlan,
  isOutlineContentDraft,
  resizeOutline,
  seriesPlanProblem,
  type OutlineContent as Content,
  type OutlineEntry as Entry,
  type CharacterReference,
} from "../series-plan";

type Outline = {
  id: string;
  episode_id: string;
  version_no: number;
  status: string;
  base_version_id: string | null;
  created_by: string;
  created_at: string;
  confirmed_by: string | null;
};
type Detail = Outline & {
  content: Content;
  source_snapshot: {
    story: string;
    story_sha256: string;
    source_name: string;
    source_id: string | null;
    source_sha256: string | null;
    analysis_id: string | null;
    analysis_version_no: number | null;
    series_plan_references?: { characters: CharacterReference[] };
  };
};
type Source = { id: string; import_no: number; original_name: string };
type Analysis = { id: string; version_no: number; source_name: string };
const initial = {
  mode: "manual",
  story: "",
  source: "",
  analysis: "",
  count: "",
  seconds: "",
  key: "",
};
const inputValid = (v: unknown): v is typeof initial =>
  !!v &&
  typeof v === "object" &&
  Object.keys(initial).every(
    (k) => typeof (v as Record<string, unknown>)[k] === "string",
  );
const outlineDraftValid = (
  v: unknown,
): v is { content: Content; key: string } => {
  if (!v || typeof v !== "object") return false;
  const { content, key } = v as { content?: Content; key?: unknown };
  return typeof key === "string" && isOutlineContentDraft(content);
};
const active = (run: Run | null) =>
  !!run && ["QUEUED", "RUNNING", "WAITING_REVIEW"].includes(run.status);

export default function StoryOutline({
  episode,
  writable,
  owner,
  onQueued,
  onTasks,
}: {
  episode: Episode;
  writable: boolean;
  owner: boolean;
  onQueued: () => Promise<void>;
  onTasks: () => void;
}) {
  const prefix = "/episodes/" + episode.id;
  const list = usePagedList<Outline>(prefix + "/story-outlines");
  const sources = usePagedList<Source>(prefix + "/story-sources");
  const analyses = usePagedList<Analysis>(prefix + "/story-analyses");
  const draft = useSessionDraft({
    id: JSON.stringify([episode.id, "outline-input"]),
    episodeId: episode.id,
    label: "分集大纲输入",
    initial,
    validate: inputValid,
  });
  const value = draft.value;
  const [detail, setDetail] = useState<Detail | null>(null);
  const [selected, setSelected] = useState("");
  const [loading, setLoading] = useState(false);
  const [detailError, setDetailError] = useState("");
  const [run, setRun] = useState<Run | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const live = useRef(true);
  const saving = useRef(false);
  const sequence = useRef(0);
  const submitted = useRef(0);
  const writerKey = useRef({ version: "", key: "" });
  const [creation, setCreation] = useState(initialCreationOptions);
  const requestedOutline = useSearchParams().get("outline");
  useEffect(() => {
    if (!requestedOutline || !isResourceId(requestedOutline)) return;
    const controller = new AbortController();
    const ticket = ++sequence.current;
    setSelected(requestedOutline);
    setDetail(null);
    setDetailError("");
    setLoading(true);
    void api<Detail>(`${prefix}/story-outlines/${requestedOutline}`, {
      signal: controller.signal,
    })
      .then((result) => {
        if (controller.signal.aborted || ticket !== sequence.current) return;
        if (result.id !== requestedOutline || result.episode_id !== episode.id)
          throw new Error("大纲版本不属于当前剧集。");
        setDetail(result);
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted && ticket === sequence.current)
          setDetailError(message(error));
      })
      .finally(() => {
        if (!controller.signal.aborted && ticket === sequence.current)
          setLoading(false);
      });
    return () => controller.abort();
  }, [requestedOutline, prefix, episode.id]);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
      sequence.current++;
    };
  }, []);
  useEffect(() => {
    void list.reload().catch(() => {});
  }, [list.reload]);
  useEffect(() => {
    void sources.reload().catch(() => {});
  }, [sources.reload]);
  useEffect(() => {
    void analyses.reload().catch(() => {});
  }, [analyses.reload]);
  useEffect(() => {
    let cancelled = false;
    const ticket = submitted.current;
    void api<Run[]>(prefix + "/runs?limit=100&offset=0")
      .then((rows) => {
        if (!cancelled && ticket === submitted.current)
          setRun(
            rows.find((r) => active(r)) ??
              rows.find((r) => r.workflow_type === "story_outline") ??
              null,
          );
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [prefix]);
  useEffect(() => {
    if (!active(run)) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        const result = await api<Run>("/runs/" + run!.id);
        if (cancelled) return;
        setRun(result);
        if (!active(result)) {
          if (
            result.status === "SUCCEEDED" &&
            result.workflow_type === "story_outline"
          ) {
            setNotice("分集大纲已生成，请选择版本查看并编辑。");
            await list.reload();
          }
          return;
        }
      } catch (e) {
        if (!cancelled) setError("任务状态或版本刷新失败：" + message(e));
      }
      if (!cancelled) timer = setTimeout(() => void poll(), 1500);
    }
    void poll();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [run?.id, run?.status, list.reload]);
  function change(key: keyof typeof initial, next: string) {
    draft.update({ ...value, [key]: next, key: crypto.randomUUID() });
  }
  async function refreshAfterSave() {
    try {
      await Promise.all([list.reload(), onQueued()]);
    } catch {
      if (live.current)
        setNotice("操作已保存；目录刷新失败，请重试刷新，无需再次提交。");
    }
  }
  async function show(id: string) {
    const ticket = ++sequence.current;
    setSelected(id);
    setDetail(null);
    setDetailError("");
    setLoading(true);
    try {
      const result = await api<Detail>(prefix + "/story-outlines/" + id);
      if (live.current && ticket === sequence.current) setDetail(result);
    } catch (e) {
      if (live.current && ticket === sequence.current)
        setDetailError(message(e));
    } finally {
      if (live.current && ticket === sequence.current) setLoading(false);
    }
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    const outlineCreation = { ...creation, narrative: null };
    if (
      saving.current ||
      !writable ||
      active(run) ||
      !validCreationOptions(outlineCreation)
    )
      return;
    saving.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    submitted.current++;
    const key = value.key || crypto.randomUUID();
    if (!value.key) draft.update({ ...value, key });
    const body = {
      ...creationPayload(outlineCreation),
      ...(value.mode === "manual"
        ? { story: value.story }
        : value.mode === "source"
          ? { source_id: value.source }
          : { analysis_id: value.analysis }),
      ...(value.count ? { target_episode_count: Number(value.count) } : {}),
      ...(value.seconds
        ? { episode_duration_ms: Math.round(Number(value.seconds) * 1000) }
        : {}),
    };
    try {
      const accepted = await api<{ run_id: string; status: string }>(
        prefix + "/story-outline-runs",
        {
          ...json("POST", body),
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": key,
          },
        },
      );
      if (!live.current) {
        await onQueued();
        return;
      }
      setRun({
        episode_id: episode.id,
        id: accepted.run_id,
        status: accepted.status,
        workflow_type: "story_outline",
        revision: 0,
        pending_review: null,
        error_code: null,
        created_at: new Date().toISOString(),
      });
      setNotice("大纲任务已提交，输入已固定。失败后可在任务与审核中显式重试。");
      draft.clear();
      await refreshAfterSave();
    } catch (e) {
      if (live.current) setError(message(e));
    } finally {
      saving.current = false;
      if (live.current) setBusy(false);
    }
  }
  async function confirm(impact_digest?: string) {
    if (!detail || !owner || !writable || saving.current) return false;
    saving.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await api<Detail>(
        prefix + "/story-outlines/" + detail.id + "/confirm",
        json("POST", { impact_digest }),
      );
      if (!live.current) return;
      setDetail(result);
      setNotice("此精确版本已确认，可用于对应剧集的编剧起稿。");
      await refreshAfterSave();
    } catch (e) {
      if (live.current) setError(message(e));
      return false;
    } finally {
      saving.current = false;
      if (live.current) setBusy(false);
    }
  }
  async function derive() {
    if (
      !detail ||
      !writable ||
      saving.current ||
      !validCreationOptions(creation)
    )
      return;
    saving.current = true;
    setBusy(true);
    setError("");
    const writerBody = {
      outline_version_id: detail.id,
      purpose: "EDITABLE_DRAFT",
      ...creationPayload(creation),
    };
    const signature = JSON.stringify(writerBody);
    if (writerKey.current.version !== signature)
      writerKey.current = { version: signature, key: crypto.randomUUID() };
    try {
      const accepted = await api<{ run_id: string; status: string }>(
        prefix + "/script-runs",
        {
          ...json("POST", writerBody),
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": writerKey.current.key,
          },
        },
      );
      if (!live.current) {
        await onQueued();
        return;
      }
      setRun({
        episode_id: episode.id,
        id: accepted.run_id,
        status: accepted.status,
        workflow_type: "script_draft",
        revision: 0,
        pending_review: null,
        error_code: null,
        created_at: new Date().toISOString(),
      });
      setNotice(
        "已从大纲 v" +
          detail.version_no +
          " 的第" +
          episode.episode_no +
          "集启动编剧，请到任务与审核查看。",
      );
      await refreshAfterSave();
    } catch (e) {
      if (live.current) setError(message(e));
    } finally {
      saving.current = false;
      if (live.current) setBusy(false);
    }
  }
  const blocked = busy || active(run);
  return (
    <div className="studio-outline">
      <PagePanel
        className="studio-page"
        eyebrow="编排每一集的节奏与钩子"
        title="分集大纲"
        description="把完整故事编排成每一集。编辑另存版本，确认后再选择精确版本开始编剧。"
      >
        {!writable && <Notice>当前为只读模式，可查看项目内的历史大纲。</Notice>}
        <details className="studio-analysis-input" open>
          <summary>故事与分集规划</summary>
          <form onSubmit={submit} className="grid gap-4">
            <Field>
              <FieldLabel htmlFor="outline-mode">大纲输入方式</FieldLabel>
              <ChoiceSelect
                id="outline-mode"
                aria-label="大纲输入方式"
                value={value.mode}
                onValueChange={(v) => change("mode", v)}
                disabled={!writable || blocked}
                options={[
                  { value: "manual", label: "手动输入" },
                  { value: "source", label: "已导入来源" },
                  { value: "analysis", label: "精确提炼版本" },
                ]}
              />
            </Field>
            {value.mode === "manual" ? (
              <Field>
                <FieldLabel htmlFor="outline-story">待规划故事</FieldLabel>
                <Textarea
                  id="outline-story"
                  rows={5}
                  maxLength={20000}
                  required
                  disabled={!writable || blocked}
                  value={value.story}
                  placeholder="粘贴完整故事梗概或大纲素材，AI 会按目标集数拆分每集目标、冲突、转折与结尾钩子"
                  onChange={(e) => change("story", e.target.value)}
                />
              </Field>
            ) : value.mode === "source" ? (
              <Field>
                <FieldLabel htmlFor="outline-source">大纲故事来源</FieldLabel>
                <ChoiceSelect
                  id="outline-source"
                  aria-label="大纲故事来源"
                  value={value.source}
                  onValueChange={(v) => change("source", v)}
                  disabled={!writable || blocked}
                  placeholder="选择已导入的原文"
                  options={sources.rows.map((s) => ({
                    value: s.id,
                    label: "来源 " + s.import_no + "：" + s.original_name,
                  }))}
                />
                <ListPagination
                  {...sources}
                  label="大纲故事来源"
                  count={sources.rows.length}
                />
              </Field>
            ) : (
              <Field>
                <FieldLabel htmlFor="outline-analysis">大纲提炼版本</FieldLabel>
                <ChoiceSelect
                  id="outline-analysis"
                  aria-label="大纲提炼版本"
                  value={value.analysis}
                  onValueChange={(v) => change("analysis", v)}
                  disabled={!writable || blocked}
                  placeholder="选择精确提炼版本"
                  options={analyses.rows.map((s) => ({
                    value: s.id,
                    label: "提炼 v" + s.version_no + "：" + s.source_name,
                  }))}
                />
                <ListPagination
                  {...analyses}
                  label="大纲提炼版本"
                  count={analyses.rows.length}
                />
              </Field>
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="outline-count">目标集数</FieldLabel>
                <Input
                  id="outline-count"
                  type="number"
                  min={1}
                  max={1000}
                  step={1}
                  placeholder="使用项目设定"
                  value={value.count}
                  disabled={!writable || blocked}
                  onChange={(e) => change("count", e.target.value)}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="outline-seconds">
                  单集时长（秒）
                </FieldLabel>
                <Input
                  id="outline-seconds"
                  type="number"
                  min={2.5}
                  max={1800}
                  step={0.001}
                  placeholder="使用项目设定"
                  value={value.seconds}
                  disabled={!writable || blocked}
                  onChange={(e) => change("seconds", e.target.value)}
                />
              </Field>
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">
              集数或时长留空时使用提交时的项目设定。手动输入保存在当前账号的本机草稿中。
            </p>
            {draft.recovered && <Notice>已恢复本机的大纲输入草稿。</Notice>}
            <CreationOptionsFields
              allowReview={false}
              value={creation}
              onChange={(next) => {
                setCreation(next);
                draft.update({ ...value, key: crypto.randomUUID() });
              }}
              disabled={!writable || blocked}
            />
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <Button
                type="submit"
                disabled={
                  !writable ||
                  blocked ||
                  !validCreationOptions({ ...creation, narrative: null }) ||
                  !(value.mode === "manual"
                    ? value.story.trim()
                    : value.mode === "source"
                      ? value.source
                      : value.analysis)
                }
              >
                <Sparkles className="size-4" />
                生成分集大纲
              </Button>
              <Button type="button" variant="outline" onClick={onTasks}>
                查看任务与审核
              </Button>
            </div>
          </form>
        </details>
        {error && (
          <Notice tone="error" role="alert">
            {error}
          </Notice>
        )}
        {notice && <Notice role="status">{notice}</Notice>}
        {run && (
          <div className="flex flex-wrap items-center gap-2 rounded-xl border bg-background/75 px-3.5 py-2 text-xs text-muted-foreground">
            <span>最近任务</span>
            <StatusBadge status={run.status} />
          </div>
        )}
      </PagePanel>
      <div className="studio-outline-browser items-start">
        <aside
          className="grid min-w-0 content-start gap-3 rounded-2xl border bg-card/95 p-5 shadow-xs lg:sticky lg:top-4"
          aria-label="大纲版本目录"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span
                className="grid size-7 place-items-center rounded-lg bg-primary/20 text-foreground"
                aria-hidden="true"
              >
                <ListOrdered className="size-3.5" />
              </span>
              <h3 className="text-sm font-semibold">项目大纲版本</h3>
            </div>
            <span className="rounded-full bg-secondary px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
              {list.rows.length}
            </span>
          </div>
          <p className="text-xs leading-relaxed text-muted-foreground">
            各剧集共用此目录，确认版本后可分别起稿。
          </p>
          {!list.loading && !list.rows.length && (
            <p className="rounded-xl border border-dashed bg-muted/20 px-3 py-5 text-center text-xs text-muted-foreground">
              尚无分集大纲，请先生成。
            </p>
          )}
          <div className="flex flex-col gap-1.5">
            {list.rows.map((row) => (
              <Button
                key={row.id}
                variant={selected === row.id ? "secondary" : "ghost"}
                aria-pressed={selected === row.id}
                className="h-auto w-full justify-between gap-2 rounded-xl px-3 py-2.5 whitespace-normal text-left"
                disabled={busy}
                onClick={() => void show(row.id)}
              >
                <span className="font-medium">大纲 v{row.version_no}</span>
                <span className="sr-only">{" · "}</span>
                <span
                  className={
                    row.status === "APPROVED"
                      ? "shrink-0 rounded-full bg-emerald-500/12 px-2 py-0.5 text-[11px] font-medium text-emerald-800 dark:text-emerald-200"
                      : "shrink-0 rounded-full bg-secondary px-2 py-0.5 text-[11px] font-medium text-muted-foreground"
                  }
                >
                  {row.status === "APPROVED" ? "已确认" : "待确认"}
                </span>
              </Button>
            ))}
          </div>
          <ListPagination {...list} label="分集大纲" count={list.rows.length} />
        </aside>
        <section
          className="flex min-w-0 flex-col gap-5 rounded-2xl border bg-card/95 p-6 shadow-xs"
          aria-label="大纲版本详情"
        >
          {loading && (
            <p role="status" className="text-sm text-muted-foreground">
              正在读取大纲…
            </p>
          )}
          {detailError && (
            <div className="flex flex-col gap-3">
              <Notice tone="error">{detailError}</Notice>
              <Button
                variant="outline"
                className="self-start"
                onClick={() => void show(selected)}
              >
                重试大纲详情
              </Button>
            </div>
          )}
          {!selected && (
            <div className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed bg-muted/15 px-6 py-12 text-center">
              <Layers className="size-8 text-muted-foreground/50" />
              <p className="text-sm font-medium text-foreground/80">
                选择一个版本，查看每集的目标、冲突、转折与结尾钩子。
              </p>
              <p className="text-xs text-muted-foreground">
                可在左侧切换历史大纲，或先在上方生成新的分集规划。
              </p>
            </div>
          )}
          {detail && (
            <>
              <div className="flex flex-wrap items-start justify-between gap-4 border-b pb-4">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary text-sm font-bold text-primary-foreground shadow-xs">
                    v{detail.version_no}
                  </span>
                  <div className="flex min-w-0 flex-col gap-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-lg font-semibold tracking-tight">
                        大纲 v{detail.version_no}
                      </h3>
                      <StatusBadge
                        status={
                          detail.status === "APPROVED"
                            ? "APPROVED"
                            : "READY_FOR_REVIEW"
                        }
                      />
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                      <span className="inline-flex items-center gap-1">
                        <Layers className="size-3.5" />
                        {detail.content.target_episode_count} 集
                      </span>
                      <span>·</span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="size-3.5" />
                        每集 {detail.content.episode_duration_ms / 1000} 秒
                      </span>
                      <span>·</span>
                      <span>{formatLocalTime(detail.created_at)}</span>
                      {detail.base_version_id && (
                        <span className="rounded-full bg-secondary px-2 py-0.5 text-[11px] font-medium text-secondary-foreground">
                          从历史大纲另存
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {detail.status === "DRAFT" && (
                    <ImpactButton
                      disabled={!owner || !writable || blocked}
                      endpoint={
                        detail.content.schema_version === "2.0"
                          ? `${prefix}/story-outlines/${detail.id}/approval-impact`
                          : undefined
                      }
                      onConfirm={confirm}
                    >
                      <CheckCircle2 className="size-4" />
                      确认此大纲版本
                    </ImpactButton>
                  )}
                  {detail.status === "APPROVED" && (
                    <Button
                      disabled={
                        !writable ||
                        blocked ||
                        !validCreationOptions(creation) ||
                        detail.content.episode_duration_ms !==
                          episode.target_duration_ms ||
                        !detail.content.episodes.some(
                          (e) => e.episode_no === episode.episode_no,
                        )
                      }
                      onClick={() => void derive()}
                    >
                      <PenLine className="size-4" />
                      从此大纲编写第{episode.episode_no}集剧本
                    </Button>
                  )}
                </div>
              </div>
              <details className="studio-disclosure">
                <summary>查看大纲来源与原文快照</summary>
                <div className="flex flex-col gap-2 pt-2">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <span>来源：{detail.source_snapshot.source_name}</span>
                    {detail.source_snapshot.analysis_version_no != null && (
                      <span className="rounded-full bg-secondary px-2 py-0.5 font-medium text-secondary-foreground">
                        故事提炼 v{detail.source_snapshot.analysis_version_no}
                      </span>
                    )}
                  </div>
                  <pre className="max-h-80 overflow-auto rounded-xl border bg-background/95 p-3.5 font-sans text-sm leading-6 whitespace-pre-wrap break-words">
                    {detail.source_snapshot.story}
                  </pre>
                </div>
              </details>
              {detail.status === "APPROVED" && creation.professional && (
                <NarrativeInputs
                  episode={episode}
                  value={creation.narrative ?? null}
                  onChange={(narrative) =>
                    setCreation({ ...creation, narrative })
                  }
                  disabled={!writable || blocked}
                />
              )}
              {detail.status === "DRAFT" && !owner && (
                <p className="text-xs text-muted-foreground">
                  由项目拥有者确认后才可用于编剧。
                </p>
              )}
              {detail.status === "APPROVED" &&
                (detail.content.episode_duration_ms !==
                  episode.target_duration_ms ||
                  !detail.content.episodes.some(
                    (e) => e.episode_no === episode.episode_no,
                  )) && (
                  <Notice>
                    当前剧集的集号或时长与此大纲不匹配，请调整剧集或另存大纲。
                  </Notice>
                )}
              <OutlineEditor
                key={detail.id}
                detail={detail}
                episodeId={episode.id}
                projectId={episode.project_id}
                writable={writable}
                blocked={blocked}
                onSaved={async (result) => {
                  if (!live.current) return;
                  sequence.current++;
                  setSelected(result.id);
                  setDetail(result);
                  setNotice(
                    "已另存为大纲 v" +
                      result.version_no +
                      "，新版本需要重新确认。",
                  );
                  await refreshAfterSave();
                }}
              />
            </>
          )}
        </section>
      </div>
    </div>
  );
}

function OutlineEditor({
  detail,
  episodeId,
  projectId,
  writable,
  blocked,
  onSaved,
}: {
  detail: Detail;
  episodeId: string;
  projectId: string;
  writable: boolean;
  blocked: boolean;
  onSaved: (detail: Detail) => Promise<void>;
}) {
  const draft = useSessionDraft({
    id: JSON.stringify([episodeId, "outline", detail.id]),
    episodeId,
    label: "大纲 v" + detail.version_no,
    initial: { content: detail.content, key: "" },
    validate: outlineDraftValid,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const saving = useRef(false);
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  const content = draft.value.content;
  const planningProblem =
    content.schema_version === "2.0"
      ? seriesPlanProblem(content.series_plan, content.episodes)
      : "";
  function update(next: Content) {
    draft.update({ content: next, key: crypto.randomUUID() });
  }
  function entry(index: number, key: keyof Entry, value: string) {
    update({
      ...content,
      episodes: content.episodes.map((row, i) =>
        i === index ? { ...row, [key]: value } : row,
      ),
    });
  }
  async function save(event: FormEvent) {
    event.preventDefault();
    if (saving.current || !writable || blocked || planningProblem) return;
    saving.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await api<Detail>(
        "/episodes/" + episodeId + "/story-outlines",
        {
          ...json("POST", { base_version_id: detail.id, content }),
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": draft.value.key,
          },
        },
      );
      draft.clear();
      if (live.current) await onSaved(result);
    } catch (e) {
      if (live.current) setError(message(e));
    } finally {
      saving.current = false;
      if (live.current) setBusy(false);
    }
  }
  return (
    <form onSubmit={save} className="grid gap-5" aria-label="分集大纲编辑">
      <div className="flex flex-wrap items-end justify-between gap-4 rounded-2xl border bg-muted/20 p-4">
        <Field className="w-full sm:max-w-[220px]">
          <FieldLabel htmlFor="outline-edit-duration">
            大纲单集时长（秒）
          </FieldLabel>
          <Input
            id="outline-edit-duration"
            type="number"
            min={2.5}
            max={1800}
            step={0.001}
            required
            value={content.episode_duration_ms / 1000}
            disabled={!writable || blocked || busy}
            onChange={(e) =>
              update({
                ...content,
                episode_duration_ms: Math.round(Number(e.target.value) * 1000),
              })
            }
          />
        </Field>
        <p className="text-xs leading-relaxed text-muted-foreground">
          修改会另存为新的待确认版本，原版本与已启动的编剧任务保持不变。
          {draft.recovered && "已恢复此精确版本的本机草稿。"}
        </p>
      </div>
      {draft.invalid && (
        <Notice tone="error" role="alert">
          此大纲版本的本机草稿已损坏，已加载服务器版本，请重新编辑后保存。
        </Notice>
      )}
      {content.schema_version === "1.0" ? (
        <section
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-dashed bg-muted/15 p-4"
          aria-label="全剧规划"
        >
          <div className="flex flex-col gap-0.5">
            <h4 className="text-sm font-semibold">全剧／全季规划</h4>
            <p className="text-xs text-muted-foreground">
              此版本未记录全剧规划，可按需补充跨集角色弧与主线。
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!writable || blocked || busy}
            onClick={() =>
              update({
                ...content,
                schema_version: "2.0",
                series_plan: emptySeriesPlan(content.episodes),
              })
            }
          >
            补充全剧规划
          </Button>
        </section>
      ) : (
        <>
          <SeriesPlanEditor
            plan={content.series_plan}
            episodeCount={content.episodes.length}
            projectId={projectId}
            disabled={!writable || blocked || busy}
            references={
              detail.source_snapshot.series_plan_references?.characters ?? []
            }
            onChange={(series_plan) => update({ ...content, series_plan })}
          />
          {planningProblem && writable && (
            <Notice role="status">{planningProblem}</Notice>
          )}
        </>
      )}
      <div className="grid min-w-0 gap-4">
        {content.episodes.map((row, i) => (
          <fieldset
            key={row.episode_no}
            className="studio-outline-entry grid min-w-0 gap-3.5 rounded-2xl border bg-background/80 p-5"
            disabled={!writable || blocked || busy}
          >
            <legend className="inline-flex items-center gap-1.5 rounded-full bg-secondary px-3 py-0.5 text-xs font-semibold text-foreground">
              第{row.episode_no}集
            </legend>
            <Field>
              <FieldLabel htmlFor={"outline-" + i + "-title"}>
                {"第" + row.episode_no + "集标题"}
              </FieldLabel>
              <Input
                id={"outline-" + i + "-title"}
                value={row.title}
                maxLength={160}
                required
                onChange={(e) => entry(i, "title", e.target.value)}
              />
            </Field>
            <div className="grid min-w-0 gap-3.5 md:grid-cols-2">
              {(
                [
                  ["goal", "目标"],
                  ["conflict", "冲突"],
                  ["turning_point", "转折"],
                  ["ending_hook", "结尾钩子"],
                ] as const
              ).map(([key, label]) => (
                <Field key={key}>
                  <FieldLabel htmlFor={"outline-" + i + "-" + key}>
                    {"第" + row.episode_no + "集" + label}
                  </FieldLabel>
                  <Textarea
                    id={"outline-" + i + "-" + key}
                    value={row[key]}
                    maxLength={2000}
                    required
                    rows={2}
                    onChange={(e) => entry(i, key, e.target.value)}
                  />
                </Field>
              ))}
            </div>
          </fieldset>
        ))}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={
              !writable || blocked || busy || content.episodes.length >= 1000
            }
            onClick={() =>
              update(
                resizeOutline(content, [
                  ...content.episodes,
                  {
                    episode_no: content.episodes.length + 1,
                    title: "",
                    goal: "",
                    conflict: "",
                    turning_point: "",
                    ending_hook: "",
                  },
                ]),
              )
            }
          >
            <Plus className="size-3.5" />
            追加一集
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={
              !writable || blocked || busy || content.episodes.length <= 1
            }
            onClick={() =>
              update(resizeOutline(content, content.episodes.slice(0, -1)))
            }
          >
            <Trash2 className="size-3.5" />
            移除末集
          </Button>
        </div>
        <Button
          type="submit"
          disabled={
            !writable || blocked || busy || !draft.dirty || !!planningProblem
          }
        >
          另存大纲新版本
        </Button>
      </div>
      {error && (
        <Notice tone="error" role="alert">
          {error}
        </Notice>
      )}
    </form>
  );
}
