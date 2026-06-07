# pi-statusbar

A [Pi coding-agent](https://github.com/badlogic/pi-mono/tree/main/packages/coding-agent) extension that replaces the default footer with a custom status bar.

## What it shows

- Current path from your home directory (for example `~/projs/statusline`) and git branch
- Git diff stats (`*modified`, `+staged`, `?untracked`)
- Context window usage (color-coded: green → yellow → red)
- Token usage (input/output) and session cost
- Current model and provider

## Install

```
pi install git:github.com/carlosarraes/pi-statusbar
```

Requires `@earendil-works/pi-ai` and `@earendil-works/pi-coding-agent` >= 0.49.0.

## Usage

Auto-activates on session start. No commands needed.

## License

MIT
