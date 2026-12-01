"use client";

import { Archive, Clapperboard, FolderPen } from "lucide-react";
import { PagePanel } from "@/components/ui-kit";
import { Notice, FormLabel } from "@/components/ui-kit";
import { FieldGroup } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useState, type FormEvent } from "react";
import EpisodeEditor from "@/features/episodes/components/episode-editor";
import ProjectProductionSettings from "@/features/projects/components/project-production-settings";
import ProjectDeletion from "@/features/projects/components/project-deletion";
import ProjectStorySettings from "@/features/projects/components/project-story-settings";
import { api, json, message } from "@/lib/api/client";
import type { Episode, Project } from "@/types/api";

export default function Settings({
  project,
  episodes,
  pagination,
  reload,
  onEpisodeSaved,
  onProjectSaved,
  onDeleted,
}: {
  onDeleted: () => void;
  project: Project;
  episodes: Episode[];
  pagination: React.ReactNode;
  onProjectSaved: (project: Project) => void;
  onEpisodeSaved: (episode: Episode) => void;
  reload: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  async function change(path: string, body: unknown) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await api(path, json("PATCH", body));
      await reload();
      setNotice("设置已保存");
    } catch (error) {
      setError(message(error));
    } finally {
      setBusy(false);
    }
  }
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    void change(`/projects/${project.id}`, {
      name: data.get("name"),
    });
  }
  return (
    <PagePanel
      className="studio-page studio-settings"
      eyebrow="收好每一个小宇宙"
      title="项目设置"
      description="归档不会删除历史版本；归档前请先完成或取消所有进行中的任务。实际费用及待核账估算可在项目总览查看。"
    >
      {error && (
        <Notice tone="error" className="error" role="alert">
          {error}
        </Notice>
      )}
      {notice && (
        <Notice tone="success" className="success" role="status">
          {notice}
        </Notice>
      )}
      <nav
        aria-label="设置快捷导航"
        className="flex flex-wrap items-center gap-2 rounded-2xl border bg-card px-4 py-3"
      >
        {[
          ["#settings-basic", "基础信息"],
          ["#settings-story", "项目业务设定"],
          ["#settings-visual", "视觉风格与画幅"],
          ["#settings-episodes", "剧集管理"],
          ["#settings-lifecycle", "归档与危险区"],
        ].map(([href, label]) => (
          <a
            key={href}
            href={href}
            className="rounded-lg px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
          >
            {label}
          </a>
        ))}
      </nav>
      <section
        id="settings-basic"
        className="settings-section studio-settings-section flex min-w-0 flex-col gap-5"
      >
        <div className="flex items-start gap-3">
          <span
            className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-accent text-accent-foreground"
            aria-hidden="true"
          >
            <FolderPen className="size-4" />
          </span>
          <div className="min-w-0">
            <h3>基础信息</h3>
            <p className="mt-0.5 text-sm text-muted-foreground">
              调整当前故事项目的展示名称，保存后立即同步到侧边目录与总览。
            </p>
          </div>
        </div>
        <form
          className="settings-form grid items-end gap-4 md:grid-cols-[1fr_auto]"
          onSubmit={save}
        >
          <FieldGroup className="contents">
            <FormLabel>
              项目名称
              <Input
                name="name"
                key={project.name}
                defaultValue={project.name}
                maxLength={160}
                required
                disabled={busy || project.archived}
              />
            </FormLabel>
            <Button
              variant="default"
              size="lg"
              className=""
              disabled={busy || project.archived}
            >
              保存设置
            </Button>
          </FieldGroup>
        </form>
      </section>
      <div id="settings-story">
        <ProjectStorySettings
          key={project.id}
          project={project}
          disabled={busy}
          onBusyChange={setBusy}
          onSaved={onProjectSaved}
        />
      </div>
      <div id="settings-visual">
        <ProjectProductionSettings
          project={project}
          disabled={busy}
          onBusyChange={setBusy}
          onSaved={onProjectSaved}
        />
      </div>
      <section
        id="settings-episodes"
        className="settings-section studio-settings-section flex min-w-0 flex-col gap-5"
      >
        <div className="flex items-start gap-3">
          <span
            className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-secondary text-secondary-foreground"
            aria-hidden="true"
          >
            <Clapperboard className="size-4" />
          </span>
          <div className="min-w-0">
            <h3>剧集管理</h3>
            <p className="mt-0.5 text-sm text-muted-foreground">
              编辑各集标题与目标时长，或将暂不推进的剧集归档为只读。
            </p>
          </div>
        </div>
        <ul className="episode-settings flex flex-col [&>li]:flex [&>li]:flex-wrap [&>li]:items-center [&>li]:justify-between [&>li]:gap-3 [&_small]:block">
          {episodes.map((episode) => (
            <li key={episode.id}>
              <div className="flex min-w-0 items-center gap-3">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-secondary text-xs font-semibold tabular-nums text-secondary-foreground">
                  {String(episode.episode_no).padStart(2, "0")}
                </span>
                <span className="min-w-0 font-medium">
                  第 {episode.episode_no} 集 · {episode.title}
                  <small className="muted font-normal text-muted-foreground">
                    {episode.target_duration_ms / 1000} 秒目标时长
                  </small>
                </span>
              </div>
              <div className="episode-settings-actions flex flex-wrap items-center gap-2">
                <EpisodeEditor
                  episode={episode}
                  disabled={
                    busy || project.archived || episode.status === "ARCHIVED"
                  }
                  onSaved={onEpisodeSaved}
                />
                <Button
                  variant="outline"
                  size="lg"
                  disabled={busy || project.archived}
                  onClick={() => {
                    if (
                      window.confirm(
                        episode.status === "ARCHIVED"
                          ? "恢复这集？"
                          : "归档这集并设为只读？",
                      )
                    )
                      void change(`/episodes/${episode.id}`, {
                        archived: episode.status !== "ARCHIVED",
                      });
                  }}
                >
                  {episode.status === "ARCHIVED" ? "恢复剧集" : "归档剧集"}
                </Button>
              </div>
            </li>
          ))}
        </ul>
        {pagination}
      </section>
      <div
        id="settings-lifecycle"
        className="grid min-w-0 gap-5 lg:grid-cols-2"
      >
        <section className="settings-section studio-settings-section flex min-w-0 flex-col justify-between gap-5">
          <div className="flex flex-col gap-3">
            <div className="flex items-start gap-3">
              <span
                className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-secondary text-secondary-foreground"
                aria-hidden="true"
              >
                <Archive className="size-4" />
              </span>
              <div className="min-w-0">
                <h3>{project.archived ? "恢复这个故事项目" : "归档项目"}</h3>
                <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                  归档期间，所有成员只能查看内容；历史版本与资产引用完整保留，随时可恢复编辑。
                </p>
              </div>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="lg"
              disabled={busy}
              onClick={() => {
                if (
                  window.confirm(
                    project.archived
                      ? "恢复项目并允许继续编辑？"
                      : "归档此项目并将全部内容设为只读？",
                  )
                )
                  void change(`/projects/${project.id}`, {
                    archived: !project.archived,
                  });
              }}
            >
              {project.archived ? "恢复项目" : "归档项目"}
            </Button>
          </div>
        </section>
        <ProjectDeletion
          project={project}
          disabled={busy}
          onDeleted={onDeleted}
        />
      </div>
    </PagePanel>
  );
}
