# Writing & MDX Component Guide

Drop any `.mdx` (or `.md`) file in `src/content/writing/<slug>.mdx` and put images/videos in `public/writing/<slug>/`.

## Frontmatter Schema

```yaml
---
title: "Flux LoRA Run 04: Lighting Consistency"
summary: "Comparing rank 16 vs rank 32 across 2,400 steps on mixed night exteriors."
publishedAt: 2026-12-20
topic: lora # lora | skywatch-lake | ann | engineering
tags: ["flux", "lora", "evals"]
draft: false # draft: true stays visible in `npm run dev` and hidden in `npm run build`
cover: "/writing/flux-run-04/cover.webp" # optional
coverAlt: "Side-by-side grid from epoch 8" # optional
---
```

## Available MDX Components

Import any widget at the top of an `.mdx` file right below the frontmatter:

```mdx
import CompareSlider from '../../components/mdx/CompareSlider.astro';
import SampleGrid from '../../components/mdx/SampleGrid.astro';
import RunSpec from '../../components/mdx/RunSpec.astro';
import VideoClip from '../../components/mdx/VideoClip.astro';
import Callout from '../../components/mdx/Callout.astro';
```

### `<RunSpec />` — Hyperparameters, Benchmarks, or Build Config

```mdx
<RunSpec
  title="Training Config"
  badge="FLUX.1-DEV"
  specs={{
    "Rank / Alpha": "16 / 16",
    "Steps": "2,400",
    "Learning Rate": "1e-4 cosine",
    "Dataset": "48 curated frames",
    "Hardware": "A100 80GB · 42 min"
  }}
/>
```

### `<CompareSlider />` — Interactive Before / After Image Comparison

```mdx
<CompareSlider
  before="/writing/flux-run-04/base.webp"
  after="/writing/flux-run-04/step-2400.webp"
  beforeLabel="Base"
  afterLabel="Step 2400"
  caption="Same seed (481516) and prompt at CFG 3.5."
/>
```

### `<SampleGrid />` — Lightbox Gallery with Prompt & Seed Inspector

```mdx
<SampleGrid
  columns={3}
  caption="Click any frame to zoom and inspect prompt and seed metadata."
  items={[
    {
      src: "/writing/flux-run-04/ep4.webp",
      alt: "Epoch 4 sample",
      label: "Epoch 4",
      seed: 1042,
      prompt: "wet asphalt alley under sodium streetlight, 35mm lens",
      meta: "CFG 3.5 · 28 steps"
    },
    {
      src: "/writing/flux-run-04/ep8.webp",
      alt: "Epoch 8 sample",
      label: "Epoch 8",
      seed: 1042,
      prompt: "wet asphalt alley under sodium streetlight, 35mm lens",
      meta: "CFG 3.5 · 28 steps"
    }
  ]}
/>
```

### `<VideoClip />` — Wan LoRA Clips, Playtest Captures, or UI Demos

```mdx
<VideoClip
  src="/writing/skywatch-water/rt-reflections.mp4"
  poster="/writing/skywatch-water/poster.webp"
  autoplay={true}
  caption="Hardware RT reflections on the lake surface at 4K MetalFX."
/>
```

### `<Callout />` — Highlighted Note, Result, or Caveat

```mdx
<Callout kind="result" title="Blind A/B Outcome">
  Won 13-1-1 in blind testing against both the base checkpoint and the Qwen3-8B DPO run.
</Callout>
```
