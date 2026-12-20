/**
 * Shared task-confirmation step for tasks created from the chat and from the
 * scheduler. It sends the confirmation, wires reply/template buttons, keeps a
 * task snapshot for "save as template" and updates `lastTask` for `/again`.
 */

import type { AppContext } from "./context.ts";
import { replyButton } from "./buttons.ts";
import { escapeHtml } from "./format.ts";
import { t } from "./i18n/index.ts";
import { rememberReplyTarget } from "./msgmap.ts";
import { updateRuntimeSettings, type LastTask } from "./settings.ts";

export interface TaskConfirmation {
  sessionID: string;
  alias: string;
  project: string;
  directory: string;
  text: string;
  agent?: string;
  model?: { id: string; providerID: string; name: string; variant?: string };
}

/** Send the task-created message and register reply/template/repeat hooks. */
export async function confirmTaskCreated(
  ctx: AppContext,
  task: TaskConfirmation
): Promise<number> {
  const lang = ctx.config.language;
  const messageId = await ctx.telegram.sendMessage(
    t(lang, "taskCreated", {
      project: escapeHtml(task.project),
      session: `<code>${escapeHtml(task.sessionID)}</code>`,
    }),
    { buttons: replyButton(lang, task.sessionID) }
  );
  // A reply to this confirmation continues the same session.
  rememberReplyTarget(ctx, messageId, task.sessionID);
  const snapshot: LastTask = {
    alias: task.alias,
    project: task.project,
    directory: task.directory,
    text: task.text,
    ...(task.agent !== undefined ? { agent: task.agent } : {}),
    ...(task.model !== undefined ? { model: task.model } : {}),
    at: Date.now(),
  };
  // Keep the snapshot for "Save as template" on this exact message, even if a
  // newer task overwrites `lastTask` before the owner taps the button.
  const snapshots = ctx.taskSnapshots ?? new Map<number, LastTask>();
  ctx.taskSnapshots = snapshots;
  snapshots.set(messageId, snapshot);
  if (snapshots.size > 100) {
    const oldest = snapshots.keys().next().value;
    if (oldest !== undefined) snapshots.delete(oldest);
  }
  updateRuntimeSettings(ctx.lockDir, { lastTask: snapshot });
  return messageId;
}
