/**
 * opencode-telegram-notify — local V2 client types.
 *
 * These interfaces mirror the observed opencode v2 plugin client surface
 * (`{id, setup}` activation, event envelopes, permission client).
 * They are intentionally local: the plugin has zero runtime dependencies.
 */

/** Authorization decision for a pending permission request. */
export type PermissionDecision = "once" | "always" | "reject";

/** One known project directory returned by `client.project.list`. */
export interface V2ProjectInfo {
  id?: string;
  canonical?: string;
  name?: string;
  time?: { created?: number; updated?: number; active?: number };
}

/** Minimal session info returned by `client.session.get`. */
export interface V2MessagePart {
  type?: string;
  text?: string;
  /** File/image parts: an inline data URL, a file: URL or an http(s) URL. */
  uri?: string;
  url?: string;
  mime?: string;
  name?: string;
  filename?: string;
  path?: string;
  description?: string;
}

/** One file attached to a user prompt (`session.prompt({ files })`). */
export interface PromptFileAttachment {
  /** data: URL, file: URL or absolute path accepted by the host. */
  uri: string;
  name?: string;
  description?: string;
}

/** One effort/reasoning variant of a model (`client.model.list`). */
export interface V2ModelVariantInfo {
  id?: string;
  name?: string;
}

/** One chat model returned by `client.model.list`. */
export interface V2ModelInfo {
  id?: string;
  modelID?: string;
  providerID?: string;
  name?: string;
  enabled?: boolean;
  type?: string;
  cost?: { input?: number; output?: number }[];
  /** Effort / reasoning variants available for this model. */
  variants?: V2ModelVariantInfo[];
  /** Context/output window reported by the host (opencode v2). */
  limit?: { context?: number; output?: number };
}

/** One AI provider returned by `client.provider.list`. */
export interface V2ProviderInfo {
  id?: string;
  name?: string;
}

/** One agent returned by `client.agent.list`. */
export interface V2AgentInfo {
  id?: string;
  name?: string;
  mode?: string;
  hidden?: boolean;
  model?: { id?: string; providerID?: string; variant?: string };
}

/** One custom command returned by `client.command.list`. */
export interface V2CommandInfo {
  name: string;
  description?: string;
  /** Some hosts ship a short usage hint, e.g. `<file>`. */
  argumentHint?: string;
}

/** One skill returned by `client.skill.list`. */
export interface V2SkillInfo {
  id: string;
  name: string;
  description?: string;
  autoinvoke?: boolean;
}

/** One changed file returned by `client.session.diff`. */
export interface V2FileDiff {
  file: string;
  patch: string;
  additions: number;
  deletions: number;
  status: "added" | "deleted" | "modified" | string;
  more?: boolean;
}

/** Minimal shape of one message returned by `session.context`. */
export interface V2SessionMessage {
  id?: string;
  type?: string;
  role?: string;
  /** Plain text of a `user` message (v2 stores it outside `content`). */
  text?: string;
  time?: { created?: number; completed?: number };
  content?: V2MessagePart[];
  parts?: V2MessagePart[];
}

export interface V2SessionInfo {
  id: string;
  title?: string;
  slug?: string;
  projectID?: string;
  parentID?: string;
  agent?: string;
  directory?: string;
  archived?: boolean;
  location?: { directory?: string };
  time?: { created?: number; updated?: number; busy?: number; idle?: number };
  cost?: number;
  tokens?: TokenUsageInfo;
  /** Child session result, e.g. `succeeded` or `interrupted`. */
  outcome?: string;
  /** Model that produced the session's spend (opencode v2). */
  model?: { id?: string; providerID?: string; variant?: string };
}

/** Cumulative token counters reported by the opencode v2 session surface.
 *  `reasoning` and `cache` are optional: older hosts may omit them, and the
 *  runtime guard only trusts numeric `input`/`output`. */
export interface TokenUsageInfo {
  input: number;
  output: number;
  reasoning?: number;
  cache?: { read?: number; write?: number };
}

/** Event envelope as delivered by `client.event.subscribe()`. */
export interface V2EventEnvelope {
  id: string;
  type: string;
  created?: number;
  durable?: unknown;
  location?: { directory?: string };
  data?: unknown;
}

/* --------------------------------- events -------------------------------- */

/** data payload of `permission.asked`. */
export interface PermissionAskedData {
  id: string;
  sessionID: string;
  action: string;
  resources: string[];
  save?: string[];
  source?: { type: string; messageID?: string; id?: string };
}

/** data payload of `permission.replied`. */
export interface PermissionRepliedData {
  sessionID: string;
  requestID: string;
  reply: PermissionDecision;
}

export type FormFieldType =
  | "string"
  | "number"
  | "integer"
  | "boolean"
  | "multiselect"
  | "external";

export interface FormFieldOption {
  value: string;
  label: string;
  description?: string;
}

export interface FormField {
  key: string;
  title: string;
  description?: string;
  type: FormFieldType;
  options?: FormFieldOption[];
  custom?: boolean;
  required?: boolean;
  /** Multiselect bounds; a single tap can only ever submit one item. */
  minItems?: number;
  maxItems?: number;
}

/** data payload of `form.created` (opencode v2 question flow). */
export interface FormCreatedData {
  form: {
    id: string;
    sessionID: string;
    title: string;
    metadata?: { kind?: string; tool?: { messageID?: string; id?: string } };
    fields: FormField[];
  };
}

/** data payload of `form.replied`. */
export interface FormRepliedData {
  id: string;
  sessionID: string;
  answer?: Record<string, unknown>;
}

/** data payload of `form.cancelled`. */
export interface FormCancelledData {
  id: string;
  sessionID: string;
}

/** data payload of `session.deleted`. */
export interface SessionDeletedData {
  sessionID: string;
  parentID?: string;
}

/** data payload of `session.execution.*`. */
export interface ExecutionData {
  sessionID: string;
  error?: { type?: string; message?: string };
  reason?: string;
}

/** data payload of `session.step.started` / `session.tool.*`. */
export interface StepStartedData {
  sessionID: string;
  assistantMessageID: string;
  agent?: string;
}

/** data payload of `session.created`. */
export interface SessionCreatedData {
  sessionID: string;
  parentID?: string;
  title?: string;
  slug?: string;
  agent?: string;
}

/** data payload of `session.agent.selected` (opencode v2.3+). */
export interface SessionAgentSelectedData {
  sessionID: string;
  agent?: string;
  previous?: string;
}

/* --------------------------------- client -------------------------------- */

export type PermissionReplyField = "decision" | "reply";

export interface PermissionReplyDecision {
  sessionID: string;
  requestID: string;
  decision: PermissionDecision;
  message?: string;
}

export interface PermissionReplyCompat {
  sessionID: string;
  requestID: string;
  reply: PermissionDecision;
  message?: string;
}

/** Answer payload accepted by the internal form surface. */
export type FormAnswer = Record<string, string | string[]>;

/**
 * The subset of the opencode v2 plugin client this plugin uses.
 * Everything is optional so configuration errors degrade gracefully.
 */
export interface V2Client {
  app?: { name?: string; version?: string; channel?: string };
  /** Per-plugin options from opencode.jsonc (`plugins: [{package, options}]`). */
  options?: Record<string, unknown>;
  location?: {
    directory: string;
    workspaceID?: unknown;
    project?: { id?: string; canonical?: string };
  };
  event?: {
    subscribe(options?: { signal?: AbortSignal } | AbortSignal): AsyncIterable<V2EventEnvelope>;
  };
  permission?: {
    reply(input: PermissionReplyDecision | PermissionReplyCompat): Promise<void>;
  };
  /** Known project directories (used by /task auto-discovery). */
  project?: {
    list?(input?: { directory?: string }): Promise<{ data?: V2ProjectInfo[] } | V2ProjectInfo[]>;
  };
  /** Available agents (menu task setup). */
  agent?: {
    list?(input?: { directory?: string }): Promise<{ data?: V2AgentInfo[] } | V2AgentInfo[]>;
  };
  /** Available chat models (menu task setup). */
  model?: {
    list?(input?: {
      directory?: string;
      type?: string;
    }): Promise<{ data?: V2ModelInfo[] } | V2ModelInfo[]>;
  };
  /** Active AI providers (display names next to models). */
  provider?: {
    list?(input?: {
      directory?: string;
    }): Promise<{ data?: V2ProviderInfo[] } | V2ProviderInfo[]>;
  };
  /** Custom commands of a project (`/commands` catalog). */
  command?: {
    list?(input?: {
      directory?: string;
    }): Promise<{ data?: V2CommandInfo[] } | V2CommandInfo[]>;
  };
  /** Skills of a project (`/skills` catalog). */
  skill?: {
    list?(input?: {
      directory?: string;
    }): Promise<{ data?: V2SkillInfo[] } | V2SkillInfo[]>;
  };
  /**
   * Internal hint used by the v1 adapter: which key its permission surface
   * expects. Undefined means "probe `decision`, then `reply`".
   */
  permissionReplyField?: PermissionReplyField;
  session?: {
    get(input: { sessionID: string }): Promise<V2SessionInfo>;
    /** Create a session, optionally at another location (directory). */
    create?(input: {
      title?: string;
      location?: { directory: string };
      agent?: string;
    }): Promise<V2SessionInfo>;
    /** Transcript of the session (newest last). */
    context?(input: {
      sessionID: string;
    }): Promise<{ data?: V2SessionMessage[] } | V2SessionMessage[]>;
    /** Admit a user prompt into the session. */
    prompt?(input: {
      sessionID: string;
      text: string;
      delivery?: "steer" | "queue";
      files?: PromptFileAttachment[];
    }): Promise<unknown>;
    /** Run a named command (custom command or skill) in the session. */
    command?(input: {
      sessionID: string;
      name: string;
      text: string;
      delivery?: "steer" | "queue";
      files?: PromptFileAttachment[];
    }): Promise<unknown>;
    /** Stop the running task in the session. */
    interrupt?(input: { sessionID: string }): Promise<unknown>;
    /** Changed files of the newest turn (opencode v2). */
    diff?(input: {
      sessionID: string;
      from?: string;
      to?: string;
    }): Promise<{ data?: V2FileDiff[] } | V2FileDiff[]>;
    /** Switch the model used from the next call on. */
    switchModel?(input: {
      sessionID: string;
      model: { id: string; providerID: string; variant?: string };
    }): Promise<unknown>;
    /** Switch the agent used from the next call on. */
    switchAgent?(input: { sessionID: string; agent: string }): Promise<unknown>;
    /**
     * Recent sessions for this root (opencode v2.4.5+). Restart recovery uses
     * it to find sessions that still have pending forms.
     */
    list?(input?: {
      limit?: number;
      archived?: boolean;
      directory?: string;
      /** Title substring search (host-side). */
      search?: string;
      order?: "asc" | "desc";
    }): Promise<{ data?: V2SessionInfo[] } | V2SessionInfo[]>;
    /** Rename or archive a session. */
    update?(input: {
      sessionID: string;
      title?: string;
      archived?: boolean;
    }): Promise<unknown>;
    /** Some SDK builds expose the same update as `patch`. */
    patch?(input: {
      sessionID: string;
      title?: string;
      archived?: boolean;
    }): Promise<unknown>;
    /** Delete a session (and its child sessions). */
    remove?(input: { sessionID: string }): Promise<unknown>;
    /** Delete a session; some SDK builds expose `delete` instead of `remove`. */
    delete?(input: { sessionID: string }): Promise<unknown>;
    /** Summarize the history in place. */
    compact?(input: { sessionID: string; id?: string }): Promise<unknown>;
    /** Create a child session with this session's history. */
    fork?(input: { sessionID: string; before?: string }): Promise<V2SessionInfo>;
    /** Revert surface (operation ids `session.revert.stage|commit|clear`). */
    revert?: {
      stage?(input: { sessionID: string; messageID: string; files?: boolean }): Promise<unknown>;
      commit?(input: { sessionID: string }): Promise<unknown>;
      clear?(input: { sessionID: string }): Promise<unknown>;
    };
    /** Stage a reversible boundary at a message. */
    stageRevert?(input: {
      sessionID: string;
      messageID: string;
      files?: boolean;
    }): Promise<unknown>;
    /** Apply the staged revert. */
    commitRevert?(input: { sessionID: string }): Promise<unknown>;
    /** Sessions whose agent is running right now. */
    active?(input?: {
      directory?: string;
    }): Promise<
      | { data?: V2SessionInfo[] | Record<string, { type?: string }> }
      | V2SessionInfo[]
      | Record<string, { type?: string }>
    >;
    /** Newer hosts expose the form API under `session.form`. */
    form?: {
      list?(input: {
        sessionID: string;
      }): Promise<FormCreatedData["form"][] | { data?: FormCreatedData["form"][] }>;
      reply(input: { sessionID: string; formID: string; answer: FormAnswer }): Promise<unknown>;
      cancel?(input: { sessionID: string; formID: string; message?: string }): Promise<unknown>;
    };
    /** Some v2 builds expose question answering under `session.question`. */
    question?: LooseQuestion;
  };
  /** Question (form) surface of the opencode v2 SDK (global namespace). */
  question?: LooseQuestion;
}

/** Loose typing for the question fallback surfaces of the v2 SDK. */
export interface LooseQuestion {
  reply?: (input: {
    requestID: string;
    answers?: string[][];
    sessionID?: string;
    questionV2Reply?: { answers: string[][] };
  }) => Promise<unknown>;
  reject?: (input: { requestID: string; sessionID?: string }) => Promise<unknown>;
  list?: (input: { directory: string }) => Promise<unknown>;
}

/** Plugin activation signature per opencode v2 `{id, setup}` contract. */
export type V2Setup = (client: V2Client | Promise<V2Client>) => (() => void) | undefined;

export interface V2PluginDefinition {
  id: string;
  setup: V2Setup;
}
