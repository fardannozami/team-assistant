import { boolean, index, integer, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { workspaceRef } from "./workspaces.js";
import { users } from "./auth.js";
import { employees } from "./employees.js";

// Naya (naya.digdaya.co): the AI team's office on top of Hermes, sharing daily's API and login.

/** Bearer tokens for Hermes agents calling /mcp. Only the sha256 is stored. */
export const apiTokens = pgTable("api_tokens", {
  id: uuid("id").defaultRandom().primaryKey(),
  workspaceId: workspaceRef(),
  name: text("name").notNull(), // usually the Hermes profile, e.g. "sales"
  tokenHash: text("token_hash").notNull().unique(), // sha256 hex
  tokenHint: text("token_hint").notNull(), // last 4 characters
  scopes: text("scopes").array().notNull().default([]),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
  expiresAt: timestamp("expires_at", { withTimezone: true }),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

/** One-time sign-in links: "Buka Naya" in daily, or "NAYA" over WhatsApp. */
export const loginLinks = pgTable("login_links", {
  id: uuid("id").defaultRandom().primaryKey(),
  codeHash: text("code_hash").notNull().unique(), // sha256 hex
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  app: text("app").notNull(), // "naya" | "web"
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  usedAt: timestamp("used_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

/** Hermes profiles people can chat with in Naya, and who may. */
export const nayaAgents = pgTable(
  "naya_agents",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: workspaceRef(),
    profile: text("profile").notNull(), // Hermes profile name, e.g. "sales"
    displayName: text("display_name").notNull(),
    description: text("description"),
    apiKey: text("api_key"), // the profile's API_SERVER_KEY, encrypted (encryptSecret)
    apiKeyHint: text("api_key_hint"),
    chatRoles: text("chat_roles").array().notNull().default([]),
    isLead: boolean("is_lead").default(false).notNull(),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex("naya_agents_workspace_profile_unique").on(t.workspaceId, t.profile)],
);

// The human half of the hybrid flow (blueprint v3): Hermes keeps the AI side of a card (triage →
// running → review), these tables keep who on the team owns it and what they decided per item.
// `board` is the Hermes board slug ("default" for the default board).

/**
 * The person in charge (PIC) of a Kanban card: someone on the team (an employee, reached over
 * WhatsApp), chosen when it is created in Naya or later. With `picPool` set and no PIC yet, the
 * most available member of that pool (sales/PM, design, development) is picked when the AI hands
 * the card over. With `picGroup` set instead, the card is the whole team's: everyone in that pool
 * is notified and may decide. A reviewed card can continue to design or development as a new card.
 */
export const nayaCards = pgTable(
  "naya_cards",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: workspaceRef(),
    board: text("board").notNull().default(""),
    taskId: text("task_id").notNull(),
    picEmployeeId: uuid("pic_employee_id").references(() => employees.id, { onDelete: "set null" }),
    /** "review" | "design" | "development": pick the PIC from this pool at handover. */
    picPool: text("pic_pool"),
    /** "design" | "development": the whole team is the PIC (no single person). */
    picGroup: text("pic_group"),
    /** The card this one continues (a reviewed card handed to design or development). */
    continuesFrom: text("continues_from"),
    /** The card created to continue this one, and to which pool ("design" | "development"). */
    continuedTo: text("continued_to"),
    continuedStep: text("continued_step"),
    /**
     * The plan for after review: "design" | "development", and who in that team (null: the most
     * available one). PM/Admin, or the lead of that team, may change it.
     */
    nextStep: text("next_step"),
    nextPicEmployeeId: uuid("next_pic_employee_id").references(() => employees.id, { onDelete: "set null" }),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    /**
     * The card's state its instructor (createdBy) last heard about over WhatsApp: "review" | "done";
     * null when there is nothing to tell yet, "off" for cards from before these notices.
     */
    creatorNotice: text("creator_notice"),
    /** A development card's GitHub repo ("owner/name"): its developers are invited when it reaches them. */
    githubRepo: text("github_repo"),
    /**
     * Archived in Naya (Hermes keeps the card as `archived`): when, by whom, and the Hermes status it
     * had then, which Pulihkan restores. All null for a card on the board.
     */
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    archivedBy: uuid("archived_by").references(() => users.id, { onDelete: "set null" }),
    archivedFrom: text("archived_from"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex("naya_cards_task_unique").on(t.workspaceId, t.board, t.taskId)],
);

/** One thing a person checks on a card the AI handed over: in_progress | done | feedback | rejected. */
export const nayaChecklistItems = pgTable(
  "naya_checklist_items",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: workspaceRef(),
    board: text("board").notNull().default(""),
    taskId: text("task_id").notNull(),
    /** The subtask whose result this item checks; null for the card's own result. */
    sourceTaskId: text("source_task_id"),
    title: text("title").notNull(),
    picEmployeeId: uuid("pic_employee_id").references(() => employees.id, { onDelete: "set null" }),
    status: text("status").notNull().default("in_progress"),
    /** Required for feedback (what to fix) and rejected (why); the agent reads it. */
    note: text("note"),
    /** Bumped each time the agent redoes the item after feedback (v1, v2, …). */
    version: integer("version").default(1).notNull(),
    /** When the AI handed this version to its PIC (WhatsApp sent); Tugas Saya counts waiting time from here. */
    handedAt: timestamp("handed_at", { withTimezone: true }),
    /** Last overdue reminder, so a waiting item is nudged at most once a day. */
    remindedAt: timestamp("reminded_at", { withTimezone: true }),
    decidedBy: uuid("decided_by").references(() => users.id, { onDelete: "set null" }),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("naya_checklist_items_task_idx").on(t.workspaceId, t.board, t.taskId)],
);

/**
 * Comments between people on a card. Comments to the agent live in Hermes (the task's comments,
 * which the worker reads); these stay in Naya and never reach the agent.
 */
export const nayaTeamComments = pgTable(
  "naya_team_comments",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: workspaceRef(),
    board: text("board").notNull().default(""),
    taskId: text("task_id").notNull(),
    authorId: uuid("author_id").references(() => users.id, { onDelete: "set null" }),
    body: text("body").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("naya_team_comments_task_idx").on(t.workspaceId, t.board, t.taskId)],
);

/** Feedback and rejections kept as candidate rules for the agent; a person activates them. */
export const nayaLearnedRules = pgTable("naya_learned_rules", {
  id: uuid("id").defaultRandom().primaryKey(),
  workspaceId: workspaceRef(),
  agent: text("agent"), // Hermes profile that did the work
  ruleText: text("rule_text").notNull(),
  sourceItemId: uuid("source_item_id").references(() => nayaChecklistItems.id, { onDelete: "set null" }),
  status: text("status").notNull().default("candidate"), // candidate | active
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

/**
 * Content made by video-worker (Claude Code on the host) from a topic, on Naya's Konten page: reels
 * (HyperFrames, an MP4), blog articles and social posts (a designed image rendered to JPEG).
 * Owner/Admin queue them; the worker claims one at a time and uploads the file to the API's data folder.
 */
export const nayaVideos = pgTable(
  "naya_videos",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: workspaceRef(),
    brandId: uuid("brand_id").references(() => nayaBrands.id, { onDelete: "set null" }), // its Brand Bible goes into the prompt
    kind: text("kind").notNull().default("reel"), // blog | post | reel
    topic: text("topic").notNull(),
    durationSec: integer("duration_sec").notNull(), // 0 for a blog or a post
    notes: text("notes"),
    voiceover: boolean("voiceover").default(true).notNull(), // false: kinetic text only, no audio
    status: text("status").notNull().default("queued"), // queued | running | done | failed
    title: text("title"),
    caption: text("caption"), // a reel's caption with hashtags, a post's caption, or a blog's summary
    body: text("body"), // a blog's article, in Markdown
    hashtags: text("hashtags"), // a post's hashtags, e.g. "#umkm #ai"
    error: text("error"),
    fileBytes: integer("file_bytes"), // set once the MP4 (reel) or JPEG (blog, post) is stored
    /** Posting to Instagram Reels: null (not posted) | publishing | published | failed. */
    instagramStatus: text("instagram_status"),
    instagramMediaId: text("instagram_media_id"),
    instagramPermalink: text("instagram_permalink"),
    instagramError: text("instagram_error"),
    instagramStartedAt: timestamp("instagram_started_at", { withTimezone: true }),
    instagramPostedAt: timestamp("instagram_posted_at", { withTimezone: true }),
    /** Posting to the Facebook Page as a Reel: null (not posted) | publishing | published | failed. */
    facebookStatus: text("facebook_status"),
    facebookMediaId: text("facebook_media_id"),
    facebookPermalink: text("facebook_permalink"),
    facebookError: text("facebook_error"),
    facebookStartedAt: timestamp("facebook_started_at", { withTimezone: true }),
    facebookPostedAt: timestamp("facebook_posted_at", { withTimezone: true }),
    /** Sending a blog to WordPress as a post: null (not sent) | publishing | published | failed. */
    wordpressStatus: text("wordpress_status"),
    wordpressPostId: text("wordpress_post_id"),
    wordpressPermalink: text("wordpress_permalink"),
    wordpressError: text("wordpress_error"),
    wordpressStartedAt: timestamp("wordpress_started_at", { withTimezone: true }),
    wordpressPostedAt: timestamp("wordpress_posted_at", { withTimezone: true }),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    startedAt: timestamp("started_at", { withTimezone: true }),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (t) => [index("naya_videos_workspace_created_idx").on(t.workspaceId, t.createdAt)],
);

/**
 * Per-workspace voiceover settings for Video Reels: which TTS makes the voice and the keys it needs
 * (bring your own key). The worker hands the chosen provider and its key to Claude's tools.
 */
export const nayaVideoSettings = pgTable("naya_video_settings", {
  id: uuid("id").defaultRandom().primaryKey(),
  workspaceId: workspaceRef().unique(),
  voiceProvider: text("voice_provider").notNull().default("edge"), // edge (free, no key) | gemini (the AI settings' key) | google | elevenlabs | heygen
  voiceGender: text("voice_gender").notNull().default("female"), // female | male
  heygenApiKey: text("heygen_api_key"), // encrypted (encryptSecret); voiceover TTS through the heygen CLI
  heygenApiKeyHint: text("heygen_api_key_hint"), // last 4 characters, for display
  googleApiKey: text("google_api_key"), // encrypted; Google Cloud Text-to-Speech
  googleApiKeyHint: text("google_api_key_hint"),
  elevenlabsApiKey: text("elevenlabs_api_key"), // encrypted; ElevenLabs
  elevenlabsApiKeyHint: text("elevenlabs_api_key_hint"),
  /** Instagram professional account the reels are posted to (Instagram API with Instagram Login). */
  instagramAccessToken: text("instagram_access_token"), // encrypted; long-lived, refreshed before posting
  instagramAccessTokenHint: text("instagram_access_token_hint"),
  instagramUserId: text("instagram_user_id"),
  instagramUsername: text("instagram_username"),
  instagramTokenRefreshedAt: timestamp("instagram_token_refreshed_at", { withTimezone: true }),
  /** Post every finished reel to Instagram right away, with its caption. */
  instagramAutoPost: boolean("instagram_auto_post").default(false).notNull(),
  /** Facebook Page the reels are posted to (a Page access token, which does not expire). */
  facebookPageToken: text("facebook_page_token"), // encrypted
  facebookPageTokenHint: text("facebook_page_token_hint"),
  facebookPageId: text("facebook_page_id"),
  facebookPageName: text("facebook_page_name"),
  /** Post every finished reel to the Facebook Page right away, with its caption. */
  facebookAutoPost: boolean("facebook_auto_post").default(false).notNull(),
  /** WordPress site the blogs are sent to (REST API, a username and an Application Password). */
  wordpressUrl: text("wordpress_url"), // https, without a trailing slash
  wordpressUsername: text("wordpress_username"),
  wordpressAppPassword: text("wordpress_app_password"), // encrypted
  wordpressAppPasswordHint: text("wordpress_app_password_hint"),
  wordpressSiteName: text("wordpress_site_name"),
  wordpressPostStatus: text("wordpress_post_status").notNull().default("draft"), // draft | publish
  /** Send every finished blog to WordPress right away. */
  wordpressAutoPost: boolean("wordpress_auto_post").default(false).notNull(),
  updatedBy: uuid("updated_by").references(() => users.id, { onDelete: "set null" }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

/**
 * Job Analyzer: a freelance job post a PM (or Owner/Admin) wants judged. job-worker (Claude Code on
 * the host, see job-worker/README.md) reads the link, page text and screenshots, scores the job and
 * drafts a proposal; the PM then tracks the proposal they sent (status, format, date) for the A/B results.
 */
export const nayaJobAnalyses = pgTable(
  "naya_job_analyses",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: workspaceRef(),
    platform: text("platform").notNull().default("Upwork"), // Upwork | Contra | another platform's name
    jobUrl: text("job_url"),
    pageText: text("page_text"), // the job page's text, pasted
    fields: jsonb("fields").notNull().default({}), // NayaJobFields: typed in, then merged with what Claude read
    extra: text("extra"),
    goal: integer("goal").notNull().default(2), // 1 analysis | 2 + proposal | 3 + chance of winning
    imageSections: text("image_sections").array().notNull().default([]), // screenshots on disk: <id>-<section>.<ext>
    status: text("status").notNull().default("queued"), // queued | running | done | failed
    error: text("error"),
    title: text("title"),
    score: integer("score"), // 0-100
    decision: text("decision"), // APPLY | CONSIDER | SKIP
    winChance: text("win_chance"), // rendah | sedang | tinggi (goal 3)
    /** { criteria: [{ name, score, max, reason }], redFlags: string[], questions: string[], sourceNote? } */
    result: jsonb("result"),
    analysis: text("analysis"), // Markdown
    /** The proposal: Claude's draft first, then the text the PM actually sent. */
    proposalText: text("proposal_text"),
    proposalStatus: text("proposal_status").notNull().default("Draft"), // NAYA_PROPOSAL_STATUSES
    proposalFormat: text("proposal_format"),
    sentDate: text("sent_date"), // YYYY-MM-DD
    tag: text("tag"),
    /** The record's id in the standalone page's export, so importing the same file twice adds nothing. */
    externalId: text("external_id"),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    startedAt: timestamp("started_at", { withTimezone: true }),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index("naya_job_analyses_workspace_created_idx").on(t.workspaceId, t.createdAt),
    uniqueIndex("naya_job_analyses_external_idx").on(t.workspaceId, t.externalId),
  ],
);

/**
 * Cek Laku: an idea and its target market, judged by a simulated marketing council (Claude Code on the
 * host with the marketing-council skill, see claude-worker/README.md).
 */
export const nayaIdeaChecks = pgTable(
  "naya_idea_checks",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: workspaceRef(),
    idea: text("idea").notNull(),
    target: text("target").notNull(),
    status: text("status").notNull().default("queued"), // queued | running | done | failed
    error: text("error"),
    score: integer("score"), // 0-100, the criteria added up (44 at most when one is fatal); the verdict follows from it (nayaIdeaVerdict)
    criteria: jsonb("criteria").$type<{ name: string; score: number; max: number; reason: string; fatal: boolean }[]>().notNull().default([]), // empty before 0047
    summary: text("summary"),
    advisors: text("advisors").array().notNull().default([]), // who sat on the council
    report: text("report"), // the council session, Markdown
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    startedAt: timestamp("started_at", { withTimezone: true }),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (t) => [index("naya_idea_checks_workspace_created_idx").on(t.workspaceId, t.createdAt)],
);

/** Per workspace: who Job Analyzer writes proposals for (profile, rate, portfolio links) and the house rules. */
export const nayaJobSettings = pgTable("naya_job_settings", {
  id: uuid("id").defaultRandom().primaryKey(),
  workspaceId: workspaceRef().unique(),
  profile: text("profile"),
  proposalRules: text("proposal_rules"), // null: the built-in rules
  updatedBy: uuid("updated_by").references(() => users.id, { onDelete: "set null" }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

/**
 * Brand Bible: a brand the AI team writes and designs for (the workspace's own, or a client's). An
 * instruction or a piece of content can name one; the workers put its bible in Claude's prompt.
 */
export const nayaBrands = pgTable(
  "naya_brands",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: workspaceRef(),
    name: text("name").notNull(),
    /** NayaBrandInput without name and isDefault: identity, voice, words, claims, visuals, documents. */
    bible: jsonb("bible").notNull().default({}),
    isDefault: boolean("is_default").notNull().default(false),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    updatedBy: uuid("updated_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex("naya_brands_workspace_name_idx").on(t.workspaceId, t.name)],
);

/**
 * A conversation with Naya over WhatsApp (Claude Code on the host): a TUGAS talked through before it
 * becomes a card, or a DISKUSI, a free chat any member may start (kind "tugas" | "diskusi"),
 * or a CEK LAKU, an idea gathered for the marketing council (kind "ceklaku"; `task_id` is then its check).
 * open | sent (became a card) | cancelled | closed (timed out or a standup came; LANJUT reopens it).
 * `turns` counts the person's messages, `briefTurn` the ones Naya has answered: more turns than
 * that is a turn waiting for Naya.
 */
export const nayaDiscussions = pgTable(
  "naya_discussions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: workspaceRef(),
    employeeId: uuid("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "cascade" }),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    kind: text("kind").notNull().default("tugas"),
    status: text("status").notNull().default("open"),
    closedReason: text("closed_reason"),
    brandId: uuid("brand_id").references(() => nayaBrands.id, { onDelete: "set null" }),
    /** [{ role: "user" | "naya", text, at }] */
    messages: jsonb("messages").notNull().default([]),
    /** The brief as Naya last wrote it: { title, body }, or { idea, target } for "ceklaku". */
    brief: jsonb("brief"),
    turns: integer("turns").notNull().default(0),
    briefTurn: integer("brief_turn").notNull().default(0),
    claimedAt: timestamp("claimed_at", { withTimezone: true }),
    claimedTurn: integer("claimed_turn"),
    board: text("board"),
    taskId: text("task_id"),
    lastActivityAt: timestamp("last_activity_at", { withTimezone: true }).defaultNow().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("naya_discussions_person").on(t.workspaceId, t.employeeId, t.status), index("naya_discussions_status").on(t.status)],
);

/**
 * Job Radar: a remote UI/UX or developer opening read from a free public job API (Greenhouse boards,
 * Himalayas, Jobicy, ...; never Upwork). Shared by every workspace: the sync (apps/api radar-sync.ts, run
 * by the worker and by "Segarkan") upserts what the sources list and turns `is_active` off for what they
 * no longer do. A row is never deleted while a workspace has a mark on it; an unmarked inactive one goes
 * after the retention period.
 */
export const nayaRadarJobs = pgTable(
  "naya_radar_jobs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    source: text("source").notNull(), // the source's id in radar-sources.ts, e.g. "greenhouse"
    externalId: text("external_id").notNull(), // the opening's id at the source (Greenhouse: "<board>:<id>")
    category: text("category").notNull(), // NAYA_RADAR_CATEGORIES: uiux | developer
    title: text("title").notNull(),
    company: text("company").notNull(),
    location: text("location"),
    salary: text("salary"),
    jobType: text("job_type"), // full-time | part-time | contract | internship | freelance | temporary
    tags: jsonb("tags").$type<string[]>().notNull().default([]),
    url: text("url").notNull(),
    summary: text("summary"), // plain text cut from the source's HTML; never HTML
    /** Normalized company + title, so the same opening listed by two sources is kept once. */
    dedupeKey: text("dedupe_key").notNull(),
    postedAt: timestamp("posted_at", { withTimezone: true }),
    fetchedAt: timestamp("fetched_at", { withTimezone: true }).defaultNow().notNull(), // first seen
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).defaultNow().notNull(),
    isActive: boolean("is_active").notNull().default(true),
  },
  (t) => [
    uniqueIndex("naya_radar_jobs_source_external_idx").on(t.source, t.externalId),
    index("naya_radar_jobs_active_category_posted_idx").on(t.isActive, t.category, t.postedAt),
    index("naya_radar_jobs_dedupe_idx").on(t.dedupeKey),
  ],
);

/**
 * A workspace's marks on a radar opening: bookmarked for the team (`saved`) and/or applied to through
 * the external link (`applied`, tracked by hand so nobody applies twice), plus an optional team note.
 * Every Owner, Admin and PM of the workspace shares them; `marked_by` only says who changed it last.
 */
export const nayaRadarMarks = pgTable(
  "naya_radar_marks",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: workspaceRef(),
    jobId: uuid("job_id")
      .notNull()
      .references(() => nayaRadarJobs.id, { onDelete: "cascade" }),
    saved: boolean("saved").notNull().default(false),
    applied: boolean("applied").notNull().default(false),
    note: text("note"),
    markedBy: uuid("marked_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("naya_radar_marks_workspace_job_idx").on(t.workspaceId, t.jobId),
    index("naya_radar_marks_workspace_marks_idx").on(t.workspaceId, t.saved, t.applied),
  ],
);

/**
 * When each radar source was last fetched and how it went: the manual refresh cooldown, a source's own
 * minimum interval (Remotive asks for at most four reads a day), "terakhir disinkronkan" and the
 * per-source status the page shows. A source is claimed by moving `last_attempt_at`, so two syncs
 * running at once never fetch the same source twice.
 */
export const nayaRadarSources = pgTable("naya_radar_sources", {
  source: text("source").primaryKey(),
  lastAttemptAt: timestamp("last_attempt_at", { withTimezone: true }),
  lastSuccessAt: timestamp("last_success_at", { withTimezone: true }),
  lastError: text("last_error"),
  lastCount: integer("last_count").notNull().default(0), // openings kept from the last successful fetch
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});
