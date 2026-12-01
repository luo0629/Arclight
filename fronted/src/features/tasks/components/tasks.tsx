"use client";

import { PagePanel } from "@/components/ui-kit";
import {
  EmptyState,
  StatusBadge,
  Notice,
  FormLabel,
} from "@/components/ui-kit";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { isResourceId } from "@/lib/routes";
import usePagedList from "@/hooks/use-paged-list";
import { useProjectEvents } from "@/features/projects/project-events";
import ListPagination from "@/components/shared/list-pagination";
import { api, json, message } from "@/lib/api/client";
import { eventTypeText } from "@/lib/status";
import { runErrorMessage } from "@/lib/run-errors";
import type { Run } from "@/types/api";
import CharacterMatching from "@/features/story/components/character-matching";
import ImpactButton from "@/features/dependencies/components/impact-button";
import ScreenwriterProgress from "@/features/tasks/components/screenwriter-progress";
import { NarrativeApproval } from "@/features/editor/components/script-narrative";
import {
  StoryboardPerformanceApproval,
  type PerformanceReviewInput,
} from "@/features/editor/components/performance-review";
import ArtProgress from "./art-progress";
import MediaTasks from "./media-tasks";
import ProducerStart from "./producer-start";
import ProducerProgress from "./producer-progress";

type Act = (action: () => Promise<unknown>) => Promise<boolean>;
function reviewVersionId(run: Run) {
  return run.pending_review && "version_id" in run.pending_review
    ? run.pending_review.version_id
    : "";
}
export default function Tasks({
  projectId,
  episodeId,
  runs,
  owner,
  writable,
  busy,
  act,
  reload,
  pagination,
}: {
  projectId: string;
  episodeId: string;
  runs: Run[];
  pagination: React.ReactNode;
  owner: boolean;
  writable: boolean;
  busy: boolean;
  act: Act;
  reload: () => Promise<void>;
}) {
  const [eventRun, setEventRun] = useState("");
  const [historyOpen, setHistoryOpen] = useState(false);
  const [reviewInputs, setReviewInputs] = useState<
    Record<string, PerformanceReviewInput>
  >({});
  const [storyboardSchemas, setStoryboardSchemas] = useState<
    Record<string, boolean>
  >({});
  const storyboardReady = useCallback(
    (id: string, supportsIntent: boolean) =>
      setStoryboardSchemas((schemas) => ({ ...schemas, [id]: supportsIntent })),
    [],
  );
  const [readyCandidates, setReadyCandidates] = useState<string[]>([]);
  const candidateReady = useCallback(
    (id: string) =>
      setReadyCandidates((ids) => (ids.includes(id) ? ids : [...ids, id])),
    [],
  );
  const requestedRun = useSearchParams().get("run");
  const pinScope = `${episodeId}:${requestedRun ?? ""}`;
  const currentPinScope = useRef(pinScope);
  currentPinScope.current = pinScope;
  const [pinned, setPinned] = useState<Run | null>(null);
  const [pinError, setPinError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    setPinned(null);
    setPinError("");
    if (requestedRun && isResourceId(requestedRun))
      void api<Run>(`/runs/${requestedRun}`, { signal: controller.signal })
        .then((row) => {
          if (controller.signal.aborted) return;
          if (row.id !== requestedRun || row.episode_id !== episodeId)
            throw new Error("任务不属于当前剧集。");
          setPinned(row);
        })
        .catch((error: unknown) => {
          if (!controller.signal.aborted) setPinError(message(error));
        });
    return () => controller.abort();
  }, [requestedRun, episodeId]);
  const visibleRuns =
    pinned &&
    pinned.id === requestedRun &&
    pinned.episode_id === episodeId &&
    !runs.some((row) => row.id === pinned.id)
      ? [pinned, ...runs]
      : runs;
  const primaryRuns = visibleRuns.filter(
    (run, index) =>
      index === 0 ||
      run.id === requestedRun ||
      ["QUEUED", "RUNNING", "WAITING_REVIEW"].includes(run.status),
  );
  const primaryIds = new Set(primaryRuns.map((run) => run.id));
  const historyRuns = visibleRuns.filter((run) => !primaryIds.has(run.id));
  useEffect(() => {
    setHistoryOpen(false);
    setEventRun("");
  }, [episodeId]);
  async function action(
    run: Run,
    command: string,
    decision?: string,
    impact_digest?: string,
  ) {
    if (run.workflow_type === "producer" || run.automatic_production_id)
      return false;
    const versionId = reviewVersionId(run);
    const input = reviewInputs[versionId] ?? { intentOnly: false, comment: "" };
    const payload =
      command === "resume"
        ? {
            ...run.pending_review,
            decision,
            comment: input.comment,
            ...(decision === "APPROVE" &&
            run.pending_review?.resource_type === "storyboard" &&
            storyboardSchemas[versionId] === true &&
            input.intentOnly
              ? { performance_intent_only: true }
              : {}),
            expected_revision: run.revision,
            impact_digest,
          }
        : undefined;
    return act(async () => {
      await api(`/runs/${run.id}/${command}`, {
        ...json("POST", payload),
        ...(command === "restart"
          ? { headers: { "Idempotency-Key": crypto.randomUUID() } }
          : {}),
      });
      await reload();
      if (pinned?.id === run.id) {
        setPinned(null);
        try {
          const latest = await api<Run>(`/runs/${run.id}`);
          if (
            currentPinScope.current === pinScope &&
            latest.id === run.id &&
            latest.episode_id === episodeId
          )
            setPinned(latest);
        } catch (cause) {
          if (currentPinScope.current === pinScope)
            setPinError(
              `操作已保存；指定任务刷新失败，请重新打开：${message(cause)}`,
            );
        }
      }
      setReviewInputs((inputs) => ({
        ...inputs,
        [versionId]: { intentOnly: false, comment: "" },
      }));
    });
  }
  function renderRunCard(run: Run, featured = false) {
    return (
      <article
        className={`task flex min-w-0 flex-col gap-3 rounded-2xl border bg-background/85 p-5 shadow-xs transition-colors hover:border-input hover:bg-card${run.workflow_type === "producer" ? " lg:col-span-2" : ""}`}
        key={run.id}
        id={`run-${run.id}`}
        aria-label={requestedRun === run.id ? "所选创作任务" : undefined}
      >
        <div className="task-heading flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <strong>
              {run.workflow_type === "producer"
                ? run.automatic_production_id
                  ? "短剧自动制作"
                  : "Producer 生产协作"
                : run.workflow_type === "continuity_review"
                  ? "画面连续性审查"
                  : run.workflow_type === "art_proposal"
                    ? "美术提案生成"
                    : ["script_rewrite", "script_rewrite_draft"].includes(
                          run.workflow_type,
                        )
                      ? "剧本局部改写"
                      : run.workflow_type === "script_draft"
                        ? "剧本草稿"
                        : run.workflow_type === "story_outline"
                          ? "分集大纲"
                          : run.workflow_type === "story_analysis"
                            ? "故事提炼"
                            : run.workflow_type === "storyboard"
                              ? "分镜创作"
                              : "剧本与分镜创作"}
            </strong>
            {featured && historyRuns.length > 0 && (
              <span className="rounded-full bg-secondary px-2 py-0.5 text-[11px] font-medium text-secondary-foreground">
                最新一次
              </span>
            )}
          </div>
          <StatusBadge status={run.status} />
        </div>
        <p className="muted text-sm text-muted-foreground">
          {new Date(run.created_at).toLocaleString("zh-CN")}
        </p>
        {run.workflow_type === "producer" && (
          <ProducerProgress
            projectId={projectId}
            run={run}
            writable={writable && (!run.automatic_production_id || owner)}
            busy={busy}
            reload={reload}
          />
        )}
        {[
          "screenwriter/1.0",
          "screenwriter-outline/1.0",
          "screenwriter/2.0",
          "screenwriter-rewrite/1.0",
          "screenwriter-series/1.0",
          "screenwriter-series-rewrite/1.0",
          "production/1.0",
          "production/2.0",
          "production/3.0",
          "production/4.0",
          "production/5.0",
          "production/6.0",
        ].includes(run.workflow_version ?? "") && (
          <ScreenwriterProgress
            run={run}
            writable={writable && !run.automatic_production_id}
            busy={busy}
            act={act}
            reload={reload}
          />
        )}
        {[
          "director/1.0",
          "director/2.0",
          "director/3.0",
          "director/4.0",
          "production/1.0",
          "production/2.0",
          "production/3.0",
          "production/4.0",
          "production/5.0",
          "production/6.0",
        ].includes(run.workflow_version ?? "") && (
          <ScreenwriterProgress
            agent="director"
            run={run}
            writable={writable && !run.automatic_production_id}
            busy={busy}
            act={act}
            reload={reload}
          />
        )}
        {run.workflow_type === "art_proposal" && (
          <ArtProgress
            run={run}
            writable={writable && !run.automatic_production_id}
            busy={busy}
            act={act}
            reload={reload}
          />
        )}
        {run.error_code &&
          !["art_proposal", "producer"].includes(run.workflow_type) && (
            <Notice tone="error" className="error" role="alert">
              {runErrorMessage(run.error_code)}
            </Notice>
          )}
        {run.automatic_production_id && run.pending_review && (
          <p className="text-sm text-muted-foreground">
            本环节由短剧制作流程处理。
          </p>
        )}
        {!run.automatic_production_id &&
          run.pending_review &&
          ["script", "storyboard"].includes(run.pending_review.resource_type) &&
          "version_id" in run.pending_review && (
            <p>
              等待审核：
              {run.pending_review.resource_type === "script" ? "剧本" : "分镜"}
              版本
            </p>
          )}
        {owner &&
          writable &&
          !run.automatic_production_id &&
          run.pending_review &&
          ["script", "storyboard"].includes(run.pending_review.resource_type) &&
          "version_id" in run.pending_review && (
            <>
              {run.pending_review.resource_type === "script" && (
                <NarrativeApproval
                  key={run.pending_review.version_id}
                  episodeId={run.episode_id}
                  versionId={run.pending_review.version_id}
                  onReady={candidateReady}
                />
              )}
              {run.pending_review.resource_type === "storyboard" && (
                <StoryboardPerformanceApproval
                  key={run.pending_review.version_id}
                  episodeId={run.episode_id}
                  versionId={run.pending_review.version_id}
                  value={
                    reviewInputs[run.pending_review.version_id] ?? {
                      intentOnly: false,
                      comment: "",
                    }
                  }
                  disabled={busy}
                  onReady={storyboardReady}
                  onChange={(value) =>
                    setReviewInputs((inputs) => ({
                      ...inputs,
                      [reviewVersionId(run)]: value,
                    }))
                  }
                />
              )}
              <FormLabel>
                {reviewInputs[run.pending_review.version_id]?.intentOnly
                  ? "表演意图确认理由（必填）"
                  : "审核意见"}
                <Textarea
                  value={
                    reviewInputs[run.pending_review.version_id]?.comment ?? ""
                  }
                  onChange={(event) => {
                    const versionId = reviewVersionId(run);
                    const comment = event.target.value;
                    setReviewInputs((inputs) => ({
                      ...inputs,
                      [versionId]: {
                        intentOnly: inputs[versionId]?.intentOnly ?? false,
                        comment,
                      },
                    }));
                  }}
                  maxLength={2000}
                  placeholder="记录这次创作决定的原因"
                />
              </FormLabel>
              <div className="button-row flex flex-wrap items-center gap-2">
                <ImpactButton
                  variant="default"
                  size="lg"
                  className=""
                  disabled={
                    busy ||
                    (run.pending_review.resource_type === "storyboard" &&
                      (storyboardSchemas[run.pending_review.version_id] ===
                        undefined ||
                        (reviewInputs[run.pending_review.version_id]
                          ?.intentOnly === true &&
                          !reviewInputs[
                            run.pending_review.version_id
                          ]?.comment.trim()))) ||
                    (run.pending_review.resource_type === "script" &&
                      !readyCandidates.includes(run.pending_review.version_id))
                  }
                  endpoint={`/episodes/${run.episode_id}/${run.pending_review.resource_type}s/${run.pending_review.version_id}/dependency-impact`}
                  onConfirm={(digest) =>
                    action(run, "resume", "APPROVE", digest)
                  }
                >
                  {reviewInputs[run.pending_review.version_id]?.intentOnly
                    ? "仅确认表演意图并继续"
                    : "批准并继续"}
                </ImpactButton>
                <Button
                  variant="outline"
                  size="lg"
                  disabled={busy}
                  onClick={() => void action(run, "resume", "REJECT")}
                >
                  驳回该版本
                </Button>
              </div>
            </>
          )}
        {!run.automatic_production_id &&
          run.pending_review?.resource_type === "continuity_review" && (
            <p className="text-sm text-muted-foreground">
              {run.pending_review.destination === "REVISION_REQUIRED"
                ? "画面需要局部修订，请在素材审查页处理。"
                : run.pending_review.destination === "READY_FOR_REVIEW"
                  ? "审查已完成，等待人工批准并选用素材。"
                  : "审查已暂停，请在素材审查页处理人工决定。"}
            </p>
          )}
        {run.pending_review?.resource_type === "script" && (
          <CharacterMatching
            episodeId={run.episode_id}
            sourceType="scripts"
            versionId={run.pending_review.version_id}
            writable={writable}
            busy={busy}
          />
        )}
        <div className="button-row flex flex-wrap items-center gap-2">
          {writable &&
            !run.automatic_production_id &&
            run.workflow_type !== "producer" &&
            ["QUEUED", "WAITING_REVIEW"].includes(run.status) && (
              <Button
                variant="outline"
                size="lg"
                disabled={busy}
                onClick={() => {
                  if (window.confirm("取消此任务？已有版本会保留。"))
                    void action(run, "cancel");
                }}
              >
                取消任务
              </Button>
            )}
          {writable &&
            !run.automatic_production_id &&
            run.status === "FAILED" &&
            !["art_proposal", "producer"].includes(run.workflow_type) && (
              <Button
                variant="outline"
                size="lg"
                disabled={busy}
                onClick={() => void action(run, "retry")}
              >
                重试任务
              </Button>
            )}
          {writable &&
            !run.automatic_production_id &&
            run.workflow_type !== "producer" &&
            run.status === "FAILED" && (
              <Button
                variant="outline"
                size="lg"
                disabled={busy}
                onClick={() => void action(run, "restart")}
              >
                使用当前配置重新发起
              </Button>
            )}
          <Button
            variant="outline"
            size="lg"
            disabled={busy}
            onClick={() => setEventRun(run.id)}
          >
            查看执行记录
          </Button>
        </div>
        {writable &&
          !run.automatic_production_id &&
          run.workflow_type !== "producer" &&
          run.status === "FAILED" && (
            <p className="text-xs text-muted-foreground">
              重试沿用原配置；重新发起会保留原业务输入，使用当前账号配置创建新任务。原调用结果未知时须先核验。
            </p>
          )}
      </article>
    );
  }
  return (
    <div className="flex min-w-0 flex-col gap-6">
      <ProducerStart
        projectId={projectId}
        episodeId={episodeId}
        writable={writable}
        busy={busy}
        reload={reload}
      />
      <PagePanel
        eyebrow="每一步都有迹可循"
        title="创作任务与审核"
        description="默认展示最新一次及进行中的任务；历史记录可按需展开查阅。"
        drawing="review"
      >
        {pinError && <Notice tone="error">{pinError}</Notice>}
        {visibleRuns.length === 0 ? (
          <EmptyState className="empty compact rounded-2xl border border-dashed bg-muted/20 py-10">
            <h3>还没有创作任务</h3>
            <p>回到创作画布，在故事起点写下灵感并生成剧本。</p>
          </EmptyState>
        ) : (
          <div className="flex min-w-0 flex-col gap-4">
            <div
              className={
                primaryRuns.length > 1
                  ? "task-list grid min-w-0 gap-4 lg:grid-cols-2"
                  : "task-list grid min-w-0 gap-4"
              }
            >
              {primaryRuns.map((run, index) => renderRunCard(run, index === 0))}
            </div>
            {historyRuns.length > 0 && (
              <details
                className="studio-disclosure"
                open={historyOpen}
                onToggle={(event) => setHistoryOpen(event.currentTarget.open)}
              >
                <summary>查看更早的历史任务（{historyRuns.length} 条）</summary>
                {historyOpen && (
                  <div className="task-list grid min-w-0 gap-4 pt-3 lg:grid-cols-2">
                    {historyRuns.map((run) => renderRunCard(run, false))}
                  </div>
                )}
              </details>
            )}
          </div>
        )}
        {pagination}
        {eventRun && (
          <EventHistory
            key={eventRun}
            runId={eventRun}
            close={() => setEventRun("")}
          />
        )}
      </PagePanel>
      <MediaTasks
        key={`${projectId}:${episodeId}`}
        projectId={projectId}
        episodeId={episodeId}
        owner={owner}
        writable={writable}
        busy={busy}
      />
    </div>
  );
}

type RunEvent = {
  id: string;
  event_type: string;
  created_at: string;
  payload_json: unknown;
};
function EventHistory({ runId, close }: { runId: string; close: () => void }) {
  const events = usePagedList<RunEvent>("/runs/" + runId + "/events");
  const { reload } = events;
  useProjectEvents(() => {
    void reload().catch(() => {});
  });
  useEffect(() => {
    void reload().catch(() => {});
  }, [reload]);
  return (
    <section
      className="event-panel flex min-w-0 flex-col gap-4 rounded-2xl border bg-background/90 p-5"
      aria-label="执行记录"
    >
      <div className="section-heading flex flex-wrap items-center justify-between gap-2 border-b pb-3">
        <div className="flex flex-col gap-0.5">
          <h3 className="text-base font-semibold tracking-tight">执行记录</h3>
          <p className="muted text-xs text-muted-foreground">按时间从早到晚</p>
        </div>
        <Button variant="outline" size="sm" onClick={close}>
          收起记录
        </Button>
      </div>
      {events.loaded && !events.rows.length && (
        <p className="hint rounded-xl border border-dashed bg-muted/20 px-4 py-6 text-center text-xs leading-relaxed text-muted-foreground">
          暂无执行记录
        </p>
      )}
      {events.rows.length > 0 && (
        <ol className="relative flex flex-col gap-2.5 border-l-2 border-border/70 pl-4">
          {events.rows.map((event) => {
            const label = eventTypeText(event.event_type);
            const failed =
              event.event_type.includes("failed") ||
              event.event_type.includes("error");
            const finished =
              event.event_type.includes("finished") ||
              event.event_type.includes("succeeded") ||
              event.event_type.includes("approved");
            return (
              <li
                key={event.id}
                className="relative flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-xl border bg-card/85 px-3.5 py-2.5 text-sm"
              >
                <span
                  className={
                    failed
                      ? "absolute -left-[22px] size-2.5 rounded-full bg-destructive ring-4 ring-background"
                      : finished
                        ? "absolute -left-[22px] size-2.5 rounded-full bg-primary ring-4 ring-background"
                        : "absolute -left-[22px] size-2.5 rounded-full bg-muted-foreground/60 ring-4 ring-background"
                  }
                  aria-hidden="true"
                />
                <strong className="font-medium text-foreground">
                  {label}
                  {label !== event.event_type && (
                    <span className="sr-only">（{event.event_type}）</span>
                  )}
                </strong>
                <time className="text-xs text-muted-foreground tabular-nums">
                  {new Date(event.created_at).toLocaleTimeString("zh-CN")}
                </time>
              </li>
            );
          })}
        </ol>
      )}
      <ListPagination {...events} label="事件" count={events.rows.length} />
    </section>
  );
}
