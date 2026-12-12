# Sound notifications

All notifications use the same two-tone `notice` sound. The `attention-sound` plugin plays it for `session.execution.succeeded`, `form.created` and `permission.asked` (immediately for all events). A question shown as an `openchamber_render` page with `awaitAnswer` does not emit a form event, so before such a call run: `powershell -NoProfile -ExecutionPolicy Bypass -File "$env:USERPROFILE\.config\opencode\notify-notice.ps1" -Kind notice` (without `-Force`, so the foreground-window check still applies).
