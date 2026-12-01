import { Check, Server, SlidersHorizontal } from "lucide-react";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

import type { ServicePreset } from "../service-settings-api";

const providerIconPaths: Record<string, string> = {
  deepseek: "/provider-icons/deepseek.svg",
  zhipu: "/provider-icons/zhipu.svg",
  qwen: "/provider-icons/qwen.svg",
  siliconflow: "/provider-icons/siliconflow.svg",
  kimi: "/provider-icons/kimi.svg",
  minimax: "/provider-icons/minimax.svg",
  volcengine: "/provider-icons/volcengine.svg",
  openai: "/provider-icons/openai.svg",
  google: "/provider-icons/google.svg",
  openrouter: "/provider-icons/openrouter.svg",
  mistral: "/provider-icons/mistral.svg",
  xai: "/provider-icons/xai.svg",
};

function ProviderBrandIcon({ id }: { id: string }) {
  const src = providerIconPaths[id];
  return (
    <span
      aria-hidden="true"
      className="flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-border/80 bg-background shadow-2xs"
    >
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt=""
          width={22}
          height={22}
          className={
            id === "kimi"
              ? "size-6 rounded-md object-contain"
              : "size-5 object-contain"
          }
          decoding="async"
        />
      ) : (
        <Server className="size-4 text-muted-foreground" />
      )}
    </span>
  );
}

export default function ServiceProviders({
  presets,
  value,
  disabled,
  onSelect,
}: {
  presets: ServicePreset[];
  value: string;
  disabled: boolean;
  onSelect: (value: string) => void;
}) {
  const itemClass =
    "group relative h-auto min-h-17 w-full min-w-0 justify-start gap-3 rounded-xl border border-border/85 bg-background/75 px-3.5 py-3 text-left whitespace-normal transition-all hover:border-foreground/20 hover:bg-background data-[state=on]:border-foreground/35 data-[state=on]:bg-primary/20 data-[state=on]:shadow-xs";
  return (
    <ToggleGroup
      type="single"
      value={value}
      onValueChange={(selected) => selected && onSelect(selected)}
      disabled={disabled}
      aria-label="选择服务商"
      className="flex w-full flex-col items-stretch gap-5"
    >
      {(
        [
          ["domestic", "国内"],
          ["international", "海外"],
        ] as const
      ).map(([group, label]) => {
        const providers = presets.filter((preset) => preset.group === group);
        if (!providers.length) return null;
        return (
          <section key={group} aria-label={label} className="min-w-0">
            <h3 className="mb-2.5 text-xs font-semibold tracking-wide text-muted-foreground">
              {label}
            </h3>
            <div className="grid min-w-0 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {providers.map((provider) => (
                <ToggleGroupItem
                  key={provider.id}
                  value={provider.id}
                  aria-label={provider.name}
                  className={itemClass}
                >
                  <ProviderBrandIcon id={provider.id} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-foreground">
                      {provider.name}
                    </span>
                    <span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground">
                      {provider.description}
                    </span>
                  </span>
                  <Check
                    aria-hidden="true"
                    className="size-3.5 shrink-0 text-foreground opacity-0 transition-opacity group-data-[state=on]:opacity-100"
                  />
                </ToggleGroupItem>
              ))}
            </div>
          </section>
        );
      })}
      <div className="grid min-w-0 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
        <ToggleGroupItem
          value="custom"
          aria-label="自定义服务商"
          className={itemClass}
        >
          <span
            aria-hidden="true"
            className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-border/80 bg-background text-muted-foreground shadow-2xs"
          >
            <SlidersHorizontal className="size-4" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold text-foreground">
              自定义服务
            </span>
            <span className="mt-0.5 block text-xs text-muted-foreground">
              自填地址、模型与密钥
            </span>
          </span>
          <Check
            aria-hidden="true"
            className="size-3.5 shrink-0 text-foreground opacity-0 transition-opacity group-data-[state=on]:opacity-100"
          />
        </ToggleGroupItem>
      </div>
    </ToggleGroup>
  );
}
