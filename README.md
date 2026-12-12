# OpenChamber / OpenCode attention sound

A small Windows-only setup that plays a short two-tone notification when an OpenCode/OpenChamber session needs your attention, but only when the app window is not focused.

## What it does

- Plays a `notice` sound for:
  - `session.execution.succeeded` (task finished)
  - `form.created` (a question/form is shown)
  - `permission.asked` (permission prompt)
- Skips the sound when the foreground app matches one of the configured focus process names (by default `OpenChamber` or `OpenCode`).
- Logs diagnostics to `%TEMP%`:
  - `opencode-attention-events.log` (plugin events)
  - `opencode-attention-sounds.log` (foreground check / played or skipped)

The plugin lives in the global OpenCode config, so it applies to all projects for the same user.

## Files

```text
attention-sound-plugin/
  AGENTS.snippet.md                 # Add this to your global AGENTS.md
  notify-notice.ps1                 # Generates/plays the WAV and checks focus
  plugins/
    attention-sound/
      index.ts                      # OpenCode plugin
```

## Requirements

- Windows
- OpenCode / OpenChamber with global config at `%USERPROFILE%\.config\opencode`
- PowerShell (uses Win32 `GetForegroundWindow` and `System.Media.SoundPlayer`)

## Install

1. Copy the files into your global OpenCode config:

   - `notify-notice.ps1` -> `%USERPROFILE%\.config\opencode\notify-notice.ps1`
   - `plugins\attention-sound\index.ts` -> `%USERPROFILE%\.config\opencode\plugins\attention-sound\index.ts`

   PowerShell example (run from this folder):

   ```powershell
   $dest = Join-Path $env:USERPROFILE '.config\opencode'
   New-Item -ItemType Directory -Force -Path (Join-Path $dest 'plugins\attention-sound') | Out-Null
   Copy-Item '.\notify-notice.ps1' (Join-Path $dest 'notify-notice.ps1') -Force
   Copy-Item '.\plugins\attention-sound\index.ts' (Join-Path $dest 'plugins\attention-sound\index.ts') -Force
   ```

2. Add the contents of `AGENTS.snippet.md` to your global instructions file:

   - `%USERPROFILE%\.config\opencode\AGENTS.md`

   This is only needed for the OpenChamber-specific `openchamber_render` + `awaitAnswer` case, because that UI does not emit a `form.created` event. The snippet tells the agent to run the sound command manually before such a call. In OpenCode, and in regular OpenChamber prompts/permissions, notifications are already handled automatically by the plugin.

3. Restart OpenChamber/OpenCode (or reload it) so the plugin is picked up.

## Test

1. Forced sound test (should always play, even if the app window is focused):

   ```powershell
   powershell -NoProfile -ExecutionPolicy Bypass -File "$env:USERPROFILE\.config\opencode\notify-notice.ps1" -Kind notice -Force
   ```

2. Focus test (should NOT play while the app window is focused):

   ```powershell
   powershell -NoProfile -ExecutionPolicy Bypass -File "$env:USERPROFILE\.config\opencode\notify-notice.ps1" -Kind notice
   ```

3. Real test: switch to another window, run a task in OpenChamber/OpenCode, and wait for it to finish. You should hear the notice.

## Notes / troubleshooting

- Sound is suppressed when the foreground process name is listed in `$focusProcessNames` near the top of `notify-notice.ps1` (default: `OpenChamber`, `OpenCode`). Add your desktop app's process name there if it differs. To discover the name:
  ```powershell
  Get-Process | Where-Object { $_.MainWindowTitle } | Select-Object ProcessName, MainWindowTitle
  ```
- This checks the foreground **GUI window** process name. It does not detect OpenCode running in a terminal (TUI), because the foreground process would be the terminal app.
- The plugin deduplicates events per project to avoid duplicate sounds when multiple project instances are open.
- To disable the plugin, remove its folder or add `"-attention-sound"` to the `plugins` array in your OpenCode config (see OpenCode plugin docs).
- Logs:
  - `%TEMP%\opencode-attention-events.log`
  - `%TEMP%\opencode-attention-sounds.log`
