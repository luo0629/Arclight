import type { ComponentProps, ReactNode } from "react";
import { Alert, AlertDescription } from "./ui/alert";
import { Badge } from "./ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "./ui/card";
import { Empty, EmptyHeader } from "./ui/empty";
import { Field, FieldLabel } from "./ui/field";
import { Skeleton } from "./ui/skeleton";
import { cn } from "@/lib/utils";
import { statusText } from "@/lib/status";
import { StoryDrawing } from "./brand-art";

export function Notice({
  tone = "info",
  className,
  children,
  role,
  ...props
}: ComponentProps<"div"> & { tone?: "info" | "error" | "success" }) {
  return (
    <Alert
      variant={tone === "error" ? "destructive" : "default"}
      role={role ?? (tone === "error" ? "alert" : "status")}
      className={cn(
        tone === "success" && "border-success/30 bg-success/10 text-success",
        className,
      )}
      {...props}
    >
      <AlertDescription className="flex flex-col gap-2 text-inherit">
        {children}
      </AlertDescription>
    </Alert>
  );
}

export function StatusBadge({ status }: { status: string }) {
  return (
    <Badge
      variant="outline"
      className={cn(
        "status w-fit shrink-0",
        ["APPROVED", "COMPLETED"].includes(status) &&
          "border-success/20 bg-success/10 text-success",
        ["READY_FOR_REVIEW", "WAITING_REVIEW"].includes(status) &&
          "border-primary/20 bg-accent text-accent-foreground",
        ["FAILED", "REJECTED"].includes(status) &&
          "border-destructive/20 bg-destructive/10 text-destructive",
      )}
    >
      {statusText[status] ?? status}
    </Badge>
  );
}

// 同时兼容包裹控件的标签与 htmlFor 标签，保持既有表单的可访问名称。
export function FormLabel({
  className,
  ...props
}: ComponentProps<typeof FieldLabel>) {
  return (
    <Field>
      <FieldLabel
        className={cn(
          "flex-col items-stretch gap-2 leading-relaxed",
          className,
        )}
        {...props}
      />
    </Field>
  );
}

export function PagePanel({
  eyebrow,
  title,
  description,
  children,
  className,
  drawing = "plane",
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  children: ReactNode;
  className?: string;
  drawing?: ComponentProps<typeof StoryDrawing>["variant"];
}) {
  return (
    <Card className={cn("page-panel gap-0 py-0 shadow-none", className)}>
      <CardHeader className="flex flex-row items-center justify-between gap-4 bg-muted/30 px-6 py-5">
        <div className="flex min-w-0 flex-col gap-1.5">
          {eyebrow && (
            <p className="text-[11px] font-semibold tracking-[0.14em] text-primary uppercase">
              {eyebrow}
            </p>
          )}
          <CardTitle
            role="heading"
            aria-level={2}
            className="text-lg font-semibold tracking-tight"
          >
            {title}
          </CardTitle>
          {description && (
            <CardDescription className="max-w-3xl text-sm leading-relaxed">
              {description}
            </CardDescription>
          )}
        </div>
        <StoryDrawing
          variant={drawing}
          className="panel-drawing hidden sm:block"
        />
      </CardHeader>
      <CardContent className="flex min-w-0 flex-col gap-5 p-6">
        {children}
      </CardContent>
    </Card>
  );
}

export function EmptyState({
  children,
  className,
  ...props
}: ComponentProps<"div">) {
  return (
    <Empty className={cn("empty min-w-0 py-12", className)} {...props}>
      <StoryDrawing variant="book" className="empty-illustration" />
      <EmptyHeader className="max-w-lg [&_h1]:text-2xl [&_h2]:text-xl [&_h3]:text-lg [&_p]:text-sm [&_p]:leading-relaxed [&_p]:text-muted-foreground">
        {children}
      </EmptyHeader>
    </Empty>
  );
}

export function LoadingState({ children }: { children: ReactNode }) {
  return (
    <div
      role="status"
      className="flex flex-col gap-3 py-6 text-sm text-muted-foreground"
    >
      <Skeleton className="h-4 w-2/3" />
      <Skeleton className="h-4 w-1/2" />
      {children}
    </div>
  );
}
