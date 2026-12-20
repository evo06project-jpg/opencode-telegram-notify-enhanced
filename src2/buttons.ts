/** Inline-button builders shared by notifications and the poller. */

import type { Language } from "./config.ts";
import type { FormChoice } from "./context.ts";
import { t } from "./i18n/index.ts";
import type { InlineButton } from "./telegram.ts";

/**
 * Under a completion/failure message: reply, continue, retry, diff and (when
 * the answer produced files or a TTS backend is available) files/speech, plus
 * one-tap follow-up actions (tests, commit, review).
 *
 * Diff is always offered: tapping it on a clean turn answers "no changes"
 * instead of forcing the user to guess whether a button is worth showing.
 */
export function notificationButtons(
  lang: Language,
  sessionID: string,
  options: { artifacts?: boolean; speak?: boolean } = {}
): InlineButton[][] {
  const extra: InlineButton[] = [];
  if (options.artifacts === true) {
    extra.push({ text: t(lang, "filesButton"), callback_data: `files:${sessionID}` });
  }
  if (options.speak === true) {
    extra.push({ text: t(lang, "speakButton"), callback_data: `speak:${sessionID}` });
  }
  const rows: InlineButton[][] = [
    [
      { text: t(lang, "viewAnswerButton"), callback_data: `last:${sessionID}` },
      { text: t(lang, "replyToButton"), callback_data: `ans:${sessionID}` },
    ],
    [
      { text: t(lang, "doItButton"), callback_data: `doit:${sessionID}` },
      { text: t(lang, "continueButton"), callback_data: `cont:${sessionID}` },
    ],
    [
      { text: t(lang, "retryButton"), callback_data: `retry:${sessionID}` },
      { text: t(lang, "diffButton"), callback_data: `diff:${sessionID}:0` },
    ],
    [
      { text: t(lang, "quickTests"), callback_data: `act:t:${sessionID}` },
      { text: t(lang, "quickCommit"), callback_data: `act:c:${sessionID}` },
      { text: t(lang, "quickReview"), callback_data: `act:r:${sessionID}` },
    ],
    ...(extra.length > 0 ? [extra] : []),
  ];
  return rows;
}

/** Under a task-created / transcript message: arm a reply, and optionally save
 * the task as a reusable template. */
export function replyButton(
  lang: Language,
  sessionID: string,
  withTemplate = true
): InlineButton[][] {
  return [
    [
      { text: t(lang, "replyToButton"), callback_data: `ans:${sessionID}` },
      ...(withTemplate
        ? [{ text: t(lang, "templateSaveButton"), callback_data: "tpl:s" }]
        : []),
    ],
  ];
}

/**
 * Question buttons. Single-choice fields use `q:<index>`; multiselect fields
 * use `qm:<index>` toggles plus a Done button.
 */
export function questionButtons(
  lang: Language,
  choices: FormChoice[],
  withSkip: boolean,
  options: { multi?: boolean; selected?: Set<string>; maxItems?: number } = {}
): InlineButton[][] {
  const rows: InlineButton[][] =
    options.multi === true
      ? choices.map((choice, index) => [
          {
            text: `${options.selected?.has(choice.value) ? "✅ " : "⬜ "}${choice.label.slice(0, 56)}`,
            callback_data: `qm:${index}`,
          },
        ])
      : choices.map((choice, index) => [
          { text: choice.label.slice(0, 60), callback_data: `q:${index}` },
        ]);
  if (options.multi === true) rows.push([{ text: t(lang, "questionDone"), callback_data: "qdone" }]);
  if (withSkip) rows.push([{ text: t(lang, "questionSkip"), callback_data: "qskip" }]);
  return rows;
}
