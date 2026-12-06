import type { Metadata } from "next";
import Image from "next/image";
import type { ReactNode } from "react";
import icon from "@kinemate/design/assets/icon.svg";
import {
  BrandMoment,
  Explainer,
  Idle,
  Intro,
  Loader,
  Lockup,
  Mark,
  palette,
  type MarkTheme,
} from "@kinemate/design";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Brand · Kinemate",
  description: "Kinemate logo, colours and motion kit.",
};

const THEMES: MarkTheme[] = ["dark", "light", "lime"];

const SURFACE: Record<MarkTheme, string> = {
  dark: "bg-carbon text-paper",
  light: "bg-white text-carbon ring-1 ring-inset ring-border",
  lime: "bg-lime text-carbon",
};

const ICON_SIZES = [88, 56, 32, 16];
const LOADER_SIZES = [48, 32, 24, 16];

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-4">
      <h2 className="font-heading text-sm font-semibold uppercase tracking-wider text-muted-foreground">
        {title}
      </h2>
      {children}
    </section>
  );
}

function Tile({
  theme = "dark",
  caption,
  className,
  children,
}: {
  theme?: MarkTheme;
  caption?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <figure
      className={cn(
        "flex min-h-40 flex-col items-center justify-center gap-4 rounded-lg p-6",
        SURFACE[theme],
        className,
      )}
    >
      {children}
      {caption && <figcaption className="text-xs opacity-70">{caption}</figcaption>}
    </figure>
  );
}

export default function BrandPage() {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-col gap-12 px-4 py-12 sm:px-6">
      <header className="flex flex-col gap-2">
        <h1 className="font-heading text-3xl font-semibold">Brand</h1>
        <p className="text-muted-foreground">
          The Ease Curve logo, its colours and its motion, rendered from{" "}
          <code>@kinemate/design</code>.
        </p>
      </header>

      <Section title="Mark">
        <div className="grid gap-4 sm:grid-cols-3">
          {THEMES.map((theme) => (
            <Tile key={theme} theme={theme} caption={theme}>
              <Mark theme={theme} size={96} />
            </Tile>
          ))}
        </div>
      </Section>

      <Section title="Lockup">
        <div className="grid gap-4">
          {THEMES.map((theme) => (
            <Tile key={theme} theme={theme} caption={theme}>
              <Lockup theme={theme} />
            </Tile>
          ))}
        </div>
      </Section>

      <Section title="App icon">
        <Tile theme="light" caption={ICON_SIZES.map((size) => `${size} px`).join(" · ")}>
          <div className="flex items-center gap-6">
            {ICON_SIZES.map((size) => (
              <Image key={size} src={icon} width={size} height={size} alt={`Kinemate app icon at ${size} px`} />
            ))}
          </div>
        </Tile>
      </Section>

      <Section title="Colour">
        <div className="flex flex-wrap gap-3">
          {Object.entries(palette).map(([name, value]) => (
            <div key={name} className="flex items-center gap-3 rounded-lg p-2 pr-4 ring-1 ring-border">
              <span className="size-8 rounded-md ring-1 ring-inset ring-border" style={{ background: value }} />
              <span className="flex flex-col text-xs">
                <span className="font-medium">{name}</span>
                <code className="text-muted-foreground">{value}</code>
              </span>
            </div>
          ))}
        </div>
        <p className="font-heading text-2xl font-semibold tracking-tight">Unbounded 600</p>
      </Section>

      <Section title="Motion">
        <div className="grid gap-4 md:grid-cols-2">
          <figure className="flex flex-col gap-2">
            <BrandMoment theme="dark" className="h-48 rounded-lg" />
            <figcaption className="text-xs text-muted-foreground">Brand moment · dark</figcaption>
          </figure>
          <figure className="flex flex-col gap-2">
            <BrandMoment theme="lime" className="h-48 rounded-lg" />
            <figcaption className="text-xs text-muted-foreground">Brand moment · lime</figcaption>
          </figure>
          <Tile caption="Intro · graph">
            <Intro />
          </Tile>
          <Tile caption="Loader · comet">
            <Loader size={120} />
          </Tile>
          <Tile caption="Idle · grid draw">
            <Idle />
          </Tile>
          <Tile caption="Explainer · linear vs ease">
            <Explainer />
          </Tile>
          <Tile caption="Loader at 48 · 32 · 24 · 16 px" className="md:col-span-2">
            <div className="flex items-center gap-8">
              {LOADER_SIZES.map((size) => (
                <Loader key={size} size={size} />
              ))}
            </div>
          </Tile>
          <Tile theme="light" caption="Loader on light at 48 · 32 · 24 · 16 px" className="md:col-span-2">
            <div className="flex items-center gap-8">
              {LOADER_SIZES.map((size) => (
                <Loader key={size} theme="light" size={size} />
              ))}
            </div>
          </Tile>
        </div>
      </Section>
    </main>
  );
}
