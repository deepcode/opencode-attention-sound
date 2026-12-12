import { spawn } from 'node:child_process';
import { appendFileSync, mkdirSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';

import { Plugin } from '@opencode/plugin';

const tempDirectory = process.env.TEMP || process.env.TMP || tmpdir();
const eventLog = join(tempDirectory, 'opencode-attention-events.log');
const lockDirectory = join(tempDirectory, 'opencode-attention-locks');
const soundScript = join(homedir(), '.config', 'opencode', 'notify-notice.ps1');
const completionDelayMs = 0;

type SoundKind = 'notice' | 'attention';

const timers = new Set<ReturnType<typeof setTimeout>>();

function log(line: string): void {
    try {
        appendFileSync(eventLog, `${new Date().toISOString()} ${line}\n`);
    } catch {}
}

function claimEvent(projectID: string, eventID: string): boolean {
    if (!eventID) {
        return false;
    }

    try {
        const lockName = eventID.replace(/[^a-zA-Z0-9_-]/g, '_');
        const projectLockDirectory = join(lockDirectory, projectID.replace(/[^a-zA-Z0-9_-]/g, '_'));
        mkdirSync(join(projectLockDirectory, lockName), { recursive: true });
        return true;
    } catch {
        return false;
    }
}

function spawnSound(kind: SoundKind): void {
    log(`play ${kind}`);

    try {
        const child = spawn(
            'powershell',
            ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', soundScript, '-Kind', kind],
            { windowsHide: true, stdio: 'ignore' },
        );

        child.on('error', (error) => log(`error ${String(error)}`));
    } catch (error) {
        log(`error ${String(error)}`);
    }
}

function play(kind: SoundKind, delayMs = 0): void {
    if (delayMs > 0) {
        const timer = setTimeout(() => {
            timers.delete(timer);
            spawnSound(kind);
        }, delayMs);

        timers.add(timer);
        log(`scheduled ${kind} ${delayMs}ms`);
        return;
    }

    spawnSound(kind);
}

function getSessionID(event: { type: string; data: unknown }): string | null {
    if (typeof event.data !== 'object' || event.data === null) {
        return null;
    }

    const data = event.data as Record<string, unknown>;

    if (typeof data.sessionID === 'string') {
        return data.sessionID;
    }

    if (typeof data.form === 'object' && data.form !== null) {
        const form = data.form as Record<string, unknown>;

        if (typeof form.sessionID === 'string') {
            return form.sessionID;
        }
    }

    return null;
}

function isTargetEvent(event: { type: string; data: unknown; location?: unknown }): boolean {
    return getSessionID(event) !== null;
}

function isTargetSession(session: { projectID?: string; parentID?: string }, projectID: string): boolean {
    return !session.parentID && session.projectID === projectID;
}

export default Plugin.define({
    id: 'attention-sound',
    async setup(ctx) {
        const controller = new AbortController();
        const projectID = ctx.location.project.id;

        try {
            mkdirSync(lockDirectory, { recursive: true });
        } catch {}

        void (async () => {
            for await (const event of ctx.event.subscribe({
                signal: controller.signal,
            })) {
                if (!['session.execution.succeeded', 'permission.asked', 'form.created'].includes(event.type)) {
                    continue;
                }

                const eventID = (event as { id?: string }).id ?? '';

                if (!claimEvent(projectID, eventID)) {
                    log(`duplicate ${eventID}`);
                    continue;
                }

                log(`${event.type} id=${eventID}`);

                if (!isTargetEvent(event)) {
                    log(`skip target ${event.type} location=${JSON.stringify(event.location)}`);
                    continue;
                }

                const sessionID = getSessionID(event) as string;

                try {
                    const session = await ctx.session.get({ sessionID });

                    if (!isTargetSession(session, projectID)) {
                        log(`skip session ${sessionID} parent=${session.parentID ?? ''} project=${session.projectID ?? ''}`);
                        continue;
                    }
                } catch (error) {
                    log(`skip get ${sessionID} ${String(error)}`);
                    continue;
                }

                if (event.type === 'session.execution.succeeded') {
                    play('notice', completionDelayMs);
                } else {
                    play('notice');
                }
            }
        })();

        return () => {
            controller.abort();

            for (const timer of timers) {
                clearTimeout(timer);
            }
            timers.clear();
        };
    },
});
