# Naya: the AI team (naya.digdaya.co)

Naya is the office of Digdaya's AI team. It is a second web app on the same API, database and login
as the dashboard (daily.digdaya.co). The team gives instructions there, reviews the agents' work and
chats with them. The agents are **Hermes Agent** profiles, running in the `hermes` container.

```
naya.digdaya.co (apps/naya)  ─┐
daily.digdaya.co (apps/web)  ─┴─▶ api (apps/api) ─┬─▶ hermes:8700  hermes-bridge (Kanban, status, usage)
                                                 ├─▶ hermes:8642  Hermes API server (chat)
                                                 └─▶ docker-socket-proxy (ops: status, logs, restart)
hermes (agents) ──MCP, Bearer ta_agent_… ──▶ api /mcp (daily data; ops tools for the ops agent)
```

## How the pieces map to the blueprint

The Hermes Kanban is the source of truth:

| Blueprint | Hermes |
|---|---|
| Instruction to the AI CEO | *Instruksi ke Naya* creates a task in **triage**. `claude-worker` is the only splitter: it works the task at once or splits it into 2–5 subtasks. Hermes' own decomposer is off (`kanban.auto_decompose: false`) and is never called |
| In progress | todo / ready / running: agents claim and work |
| Waiting for review | **review**: the agent called `request-review` |
| Selesai (approved) | Every checklist item *Selesai*: `complete --result "Disetujui oleh …"` |
| Feedback / revisi | Checklist items with *Feedback* (and none *Ditolak*): `reopen-review --reason "…"` listing each item's note. The agent sees it as a comment when it reworks |
| Review lagi | A *Selesai* card approved too early, when no other card builds on it yet: Hermes' CLI cannot leave `done`, so the bridge runs a short script in Hermes' Python that moves it `done → review` in one transaction (status event + comment `[Direview lagi oleh …]`). Its checklist items wait on their PICs again, same version; the agent does nothing. The script uses Hermes internals (`kanban_db`): check it when bumping the Hermes image |
| Ditolak | A checklist item *Ditolak*, or *Tolak seluruh kartu*: `block --kind needs_input "[Ditolak oleh …] …"` |
| Tertahan, then *Jawab & lanjutkan* | A blocked card (the agent failed, needs input, or was rejected). The optional answer is added as a comment (`[Dicoba lagi oleh …] …`) and the card goes back to the queue, where the agent reads it |
| Comments | For people only (`naya_team_comments`): the agent never reads them. People do not comment to the agent; what it should change goes in *Feedback*, and a blocked card's answer goes in *Jawab & lanjutkan*. The card's Hermes comments (the agent's results and notes, feedback, answers) show as *Hasil & catatan agent* |

### The agent roster

`packages/shared/src/naya-roster.json` lists the blueprint's agents: code, input, output, the human role that reviews them, and the instructions each one works by. When `claude-worker` splits a card, it acts as Naya Core and assigns each subtask, and the final assembly, to an agent from this roster. The agent's code becomes the Hermes assignee, and its contract becomes the system prompt. Subtasks name the earlier subtasks whose results they need. Those that need none run at the same time, up to `CLAUDE_WORKER_PARALLEL` (default 3), and the card itself runs last.

Agents that need tools the worker does not have yet (a contact-data provider for 1B, GitHub for 3C/3D) are marked `available: false` and are never picked. The research agents 1A, 4A and 4B are marked `web: true` and run with Claude Code's `WebSearch` and `WebFetch` only (no shell, files or code); they cite their sources, and 1A lists only contacts that were published, never guessed personal emails. The Agent page lists the roster. Labels such as "2B · Transcript-to-PRD & Backlog" appear on the board and in the checklist, together with the reviewer role from the blueprint.

### The human half: PIC and checklist

Hermes keeps the AI side of a card; daily's Postgres keeps the people (`naya_cards`, `naya_checklist_items`, `naya_learned_rules`, in `apps/api/src/modules/naya/checklist.ts`):

- **PIC.** Each card has a person in charge: a team member (an employee in daily), chosen in *Instruksi ke Naya* and changeable in the card detail. The default is *Otomatis*. When the AI hands the card over, it goes to the most available Sales/PM member: someone santai (standby by today's standup) first, then someone working, then someone who has not sent a standup yet, never someone who has checked out. Ties go to whoever has fewer checklist items waiting. A member's pool comes from their position (`employees.lead`: `pm_sales`; `designer`/`design`; `developer`/`development`), or else from their team's name (`nayaPoolOf` in `packages/shared`). A member decides in Naya themselves when their daily account is linked to their employee record; anyone who may review can also decide for them.
- **Handover.** When a card reaches **review**, it gets a checklist: one item per subtask result, plus the card's own result, each owned by the card's PIC. Every 10 minutes the worker calls `POST /naya/notify`, which sends the PIC a WhatsApp message with a link straight to the card (`<NAYA_WEB_URL>/#/my-tasks/<board>/<id>`). The phone comes from the person's employee record (`employees.user_id`).
- **Decisions.** The PIC (or anyone who may review) marks each item *Selesai*, *Feedback* (note required) or *Ditolak* (reason required). The card waits while any item is still *In Progress*. When the last item is decided, the card moves in Hermes in the same transaction: if Hermes refuses, the decision is not saved.
- **Next version.** Items that were not *Selesai* go back to *In Progress* as the next version (v2, v3, …) and are handed over again when the agent returns the card to review. Their notes are kept as candidate `naya_learned_rules` for the agent; activating them is still manual.
- **Follow-up email.** When the natural next step is an email to a client or prospect, the AI writes it in full. It appears in the card's discussion as a *Template email*, with buttons that copy the subject and the body to send from the PM's own account. Naya never sends it.
- **On to design or development.** A card whose checklist is all *Selesai* can continue with *Lanjut ke Designer* or *Lanjut ke Developer*. This creates a new card that waits on the approved one, so the agent reads its full result. Agent 3A writes the design requirement, or 2B writes the PRD. The new card's PIC is picked automatically from the designer or developer pool when the agent is done. A card continues only once.
- **Downloads.** The card detail offers the agent's latest result as a file under *Unduh hasil* (`GET /naya/tasks/:id/export?format=…`, `apps/api/src/modules/naya/export.ts`). The agents only write Markdown; the API converts it on request:
  - Word as `.docx`, or `.doc` (HTML that Word 97-2003 opens);
  - every Markdown table as a sheet in `.xlsx` or `.xls`, or as `.csv`. Numbers written the Indonesian way (`1.500.000`, `95,3`, `Rp 15.000.000`, `30%`) become numbers.

  - PowerPoint as `.pptx` (`apps/api/src/modules/naya/deck.ts`). The slides come from, in order: a ```` ```naya-deck ```` block (the deck as JSON, which claude-worker writes when a task asks for slides, a deck, a presentation or PPT; layouts: title, section, bullets, two_column, table, stats, quote, each with optional speaker notes), else Marp slide code in the result, else the result's own `##` sections. The card's brand (its Panduan Brand) gives the colours and the font; without one, a neutral blue theme. In the card, a `naya-deck` block shows as its list of slides, and Word and Excel leave it out.

  The text comes whole from hermes-bridge (`GET /tasks/:id/deliverable`), because the card detail cuts comments at 4,000 characters. The next-step advice and the email template that claude-worker adds are left out.
- **Tugas Saya.** It lists the cards waiting on you, and cards waiting more than 48 hours come first. Those cards also get a WhatsApp reminder at most once a day.
- **Instructing over WhatsApp.** Owner, Admin and PM can send `TUGAS` to the WhatsApp bot instead of using *Instruksi ke Naya* (`apps/api/src/modules/naya/wa-instruct.ts`). The first line is the title and the next lines are the details. A line `#<brand>` picks a brand from Panduan Brand: case, spaces and dashes do not matter, and `#tanpa` means no brand. Without that line the default brand is used. The PIC is *Otomatis*. `TUGAS` alone replies with the format and the brand list.
- **Talked through first.** A `TUGAS` does not become a card straight away. Naya discusses it first (`apps/api/src/modules/naya/discussions.ts`, table `naya_discussions`):
  - Naya restates the task, asks at most three questions, and sends a draft brief (title, brand, body) with every answer.
  - `KIRIM` sends that brief as the card, exactly as last shown. It waits while Naya is still answering the latest message.
  - `BATAL` drops the discussion. A `#<brand>` line during the discussion changes the brand.
  - `TUGAS LANGSUNG <judul>` skips the discussion.

  The bot replies with a sign-in link to the new card (12 hours, single use).
- **DISKUSI, for everyone.** Any registered member can send `DISKUSI [topik]` to chat with Naya: questions, brainstorming, help with writing. `STOP` ends the chat. Naya has no internet, tools, code access, Kanban or company data in a chat; it knows only the conversation and the photos sent in it. Asked to browse or research, it points to the research agents and offers `KIRIM`. A `#<brand>` line brings in that brand's Panduan Brand. Owner, Admin and PM can reply `KIRIM` mid-chat to turn it into a `TUGAS`: Naya writes a draft brief from the talk, and from there it is the `TUGAS` flow. One chat holds at most 40 messages; after that, `STOP` and start again. The same rules apply as for `TUGAS`: known commands pass through, the chat closes after 30 idle minutes or when a standup or check-in asks something, and `LANJUT` reopens it. The daemon answers a chat with a cheaper model (`NAYA_CHAT_MODEL`, default `haiku`) and a `TUGAS` brief with a stronger one (`NAYA_DISCUSS_MODEL`, default `sonnet`). The answers come from Claude Code on the host: [`claude-worker/discuss.py`](../claude-worker/README.md) runs under systemd and long-polls `GET /naya/discussions/next` with the internal token, so a turn starts as soon as the person writes. While a discussion is open, every message goes to it, except known commands (standup, admin, `NAYA`, `JOB`). It closes after 30 minutes without a message, or when a standup or check-in asks the person something. `LANJUT` reopens it within 24 hours.
- **The instructor hears back.** Whoever gave an instruction, from the dashboard or with `TUGAS`, gets a WhatsApp message with a sign-in link to the card twice:
  - when the AI hands it over for review, naming the reviewers;
  - when it is approved.

  A card sent back for changes is announced again when its next version is ready. Instructors who review the card themselves get only the handover. `naya_cards.creator_notice` remembers what was already sent. Cards from before this feature are marked `off` and never announced. The review notice goes out with the handover in `POST /naya/notify`. The approval notice goes out as soon as the last item is *Selesai*.

Humans decide when work is done:

- Every instruction from Naya ends with a note telling the agent to finish with `request-review`, not `complete` (`REVIEW_NOTE` in `apps/hermes-bridge/src/kanban-write.ts`). The profiles' `SOUL.md` says the same, for tasks the agents create themselves.
- `kanban.review_dispatch: false` in every profile's config. Otherwise Hermes hands review tasks to a reviewer agent, which approves them before anyone in Naya sees them.

Files an agent attaches to a task (`kanban_complete` keeps the deliverables of its scratch workspace this way, because the workspace is deleted afterwards) show under *Lampiran* in the task detail. Text files open in place, and anything can be downloaded, up to 10 MB. The bridge serves a file only when its stored path resolves inside `HERMES_HOME`.

Every action is checked against the person's daily role and written to `audit_logs`:

| Action | Roles |
|---|---|
| instruct | Owner, Admin, PM |
| review | Owner, Admin, Manager, PM |
| comment | everyone |
| chat | per agent |

What each role sees follows the blueprint's access matrix (`NAYA_VIEWS` in `packages/shared`). The menu hides a page, and the API refuses its data too:

| Page | Owner, Admin, Manager, PM | Employee |
|---|---|---|
| Kantor, Tugas Saya, Pengaturan | ✓ | ✓ |
| Papan Tugas | every card | only the cards they are the PIC of (of the card or of an item), and those cards' subtasks |
| Agent, Kalender, Pemakaian | ✓ | — (`/runtime`, `/calendar`, `/usage` answer 403) |

A card someone may not see answers 404 in its detail, attachments, checklist and comments, so its existence is not given away. In the PIC picker, employees get only names: who is santai and how much waits on whom is for those who assign work. In the office, employees see every colleague's avatar and presence, but only their own plan: `/team` sends a colleague's tasks empty, and the detail panel leaves the kanban out.

## The board and the card detail

Papan Tugas follows the flow in four columns: **Masuk**, **Dikerjakan AI**, **Review** and **Selesai**. Cards move on their own with the AI's progress and with review decisions, so there is no drag and drop and no manual status. The toolbar filters by board, person, status and text, and **PIC Saya** narrows the board to the cards that wait on you.

A card opens a panel that slides in from the right: the instruction, the checklist and the result (with its files and images) on the left, the properties on the right, and the team comments and the agent's notes below. Review is decided per checklist item (Selesai, Feedback, Ditolak); a blocked card offers *Jawab & lanjutkan*. The Kantor overlay keeps the older board.

Naya opens in light mode; the toggle in the top bar remembers the choice per browser.

## OpenCode in the office

OpenCode gets a desk when `opencode --version` works where the bridge runs, or when its session database (`opencode.db`) is readable there. It is **Working** while one of its sessions got a message in the last 3 minutes; only times and the newest session's folder name are read.
- **Local development:** the bridge runs on your machine, so it finds your own OpenCode.
- **Production:** OpenCode runs on the host, outside the `hermes` container. Set `OPENCODE_HOST_DATA` in `.env` to its data folder on the host (`~/.local/share/opencode` of the user who runs it, e.g. `/root/.local/share/opencode`). Then run `docker compose -f docker-compose.prod.yml up -d hermes`. The folder is mounted read-only. The container's user (uid 10000) must be able to read it: the folder itself needs `r-x` for others, and `opencode.db*` need `r--`.

## Claude Code in the office

Claude Code gets its own desk when `claude --version` works where the bridge runs, or when its sessions folder (`$CLAUDE_CONFIG_DIR/projects`) is readable there.
- **Working:** while one of its sessions changed in the last 3 minutes. The desk shows the project folder name.
- **Working "atas perintah <profile>":** when a Hermes agent's log shows it running `claude -p`.
- **Data read:** only session-file times and the newest session's working-folder name. Transcripts are never read.
- **Local development:** Hermes runs on your machine, so the desk shows up right away.
- **Production:** Claude Code runs on the host, outside the `hermes` container. Do **not** mount `~/.claude` into it: the agents there run tools and could read every transcript. Instead, `docker/claude-activity-sync.sh` keeps an activity-only copy. The copy has one tiny file per session changed in the last day, with the session's time and the working folder's name; project paths are hashed. Set it up once on the host:
  1. Copy the script to the server, e.g. `/opt/team-assistant/claude-activity-sync.sh`. Deploys copy only the compose file.
  2. Run it every minute as the user whose sessions should count. With cron: `* * * * * /opt/team-assistant/claude-activity-sync.sh /root/.claude/projects /var/lib/claude-activity`
  3. Set `CLAUDE_ACTIVITY_DIR=/var/lib/claude-activity` in `.env`, then run `docker compose -f docker-compose.prod.yml up -d hermes`. The folder is mounted read-only. The script writes it readable for others, so the container's user (uid 10000) can read it.
  The desk turns Working within a minute or two of a prompt, and its name is shown as the second "Coder" next to OpenCode.

## Konten

Owner and Admin get a **Konten** page (`#/content`; the old `#/video` address opens it too). It makes three kinds of content from a topic and optional notes on style or audience, all through the same queue in `naya_videos` (column `kind`), at most 5 jobs per workspace:
- **Blog**: an Indonesian article of 600–1200 words in Markdown (`body`), a summary for the meta description (`caption`), and a 1200×630 cover image. The page renders the article and offers the Markdown to copy or download as `.md`. A blog is not posted anywhere.
- **Post sosmed**: a 1080×1350 (4:5) feed image with its caption (`caption`) and 5–10 hashtags (`hashtags`), ready to copy or to post to Instagram and the Facebook Page.
- **Reels**: the 9:16 video described below.

For a blog or a post, Claude designs the image as one HTML file (invented visuals only: typography, shapes, SVG) and renders it with headless Chromium to `final.png`. The worker checks its size with `ffprobe` and converts it to JPEG, the only image format Instagram posts. The API checks that an upload is the kind's file (an MP4 for a reel, a JPEG otherwise) and keeps it next to the reels as `<id>.jpg`. A blog or a post takes 2–10 minutes; the worker gives it 20 at most.

### Reels

For a reel, Owner/Admin also pick 15, 30 or 60 seconds. [`video-worker/`](../video-worker/README.md) runs on the host next to `claude-worker` and claims jobs one at a time with the internal token. Claude Code then makes the reel with the HyperFrames skills: an Indonesian script, a TTS voiceover, synced captions, and a 9:16 render. The worker uploads the MP4 to the API, which keeps it in its data volume (`NAYA_VIDEO_DIR`, default `apps/api/data/videos`). The page plays it, offers the download, and shows a caption ready to paste. Other roles do not see the page, and the API refuses them too (`NAYA_VIEWS.videos`). Owner/Admin choose who voices the reels on the same page, along with a female or male voice:
- **Edge TTS** (the default): Microsoft Edge's online neural voices (Gadis, Ardi). It is free and needs no key, but the service is unofficial and may change.
- **Gemini TTS** (Kore, Puck): more natural than Edge. It uses the workspace's Gemini key from the dashboard's AI settings, so it needs no key of its own and shares that key's free quota. On the free tier Google uses the data. Gemini gives no word timings, so `tts.py` spreads the words over the speech by length for the captions.
- **Google Cloud TTS** (WaveNet): it has a monthly free quota, and the Google Cloud account needs billing enabled.
- **ElevenLabs**: the best voice quality. Its free plan does not allow commercial content.
- **HeyGen**: TTS through the `media-use` skill.

The last three use the workspace's own API key. It is stored encrypted in `naya_video_settings`, and only its last 4 characters are ever shown. The worker receives the provider, the voice and its key with the job (for Gemini, the AI settings' key). For Edge, Gemini, Google and ElevenLabs, Claude calls `video-worker/tts.py`, which writes `voice.mp3` and the word timings for the captions. HeyGen's key is passed to Claude as `HEYGEN_API_KEY`. When the chosen provider has no key, only silent reels (kinetic text, no TTS) can be queued, and the API refuses a voiceover request.

### Posting to Instagram and Facebook

A finished reel can go straight to Instagram Reels and to a Facebook Page's Reels, with its caption. A finished post goes to the Instagram feed and to the Page as a photo, with its caption and hashtags. Each platform has its own card on the Konten page (shown for posts and reels), its own *Posting otomatis* switch, and its own status on each reel or post (*Memposting*, *Di Instagram*/*Di Facebook* with a link, or *Gagal* with the reason and a retry button). Posting runs in the API, one platform independent of the other (`instagram_*` and `facebook_*` columns on `naya_videos`).

**Instagram** goes through the Instagram API with Instagram Login:
- **Connect:** Owner/Admin paste a long-lived Instagram User access token (from a Meta app with `instagram_business_content_publish`, for a Business or Creator account) in the *Instagram* card. The API checks it with Meta (`/me`), keeps the account id and username, and stores the token encrypted in `naya_video_settings`. Only its last 4 characters are shown.
- **Auto-post:** with *Posting otomatis* on, the API starts posting as soon as the worker reports a reel done. Posts are never posted automatically. Without it, each finished reel or post has a *Posting ke Instagram* button.
- **How:** Meta fetches the MP4 or JPEG itself, from `<API_PUBLIC_URL>/naya/videos/<id>/public`, a link signed with HMAC that lasts 2 hours. The API creates a container (Reels for a reel, `image_url` for a post), waits up to 15 minutes while Meta processes it, publishes it, and keeps the post's link (`instagram_status`, `instagram_permalink` on `naya_videos`). Without `API_PUBLIC_URL` (https), posting is off and the page says so.
- **Token:** long-lived tokens last 60 days. Posting refreshes the token when it is more than a day old, so an account that posts at least every two months stays connected. Otherwise, paste a new token.

**Facebook** goes through the Reels Publishing API (`graph.facebook.com`):
- **Connect:** Owner/Admin paste a **Page** access token with `pages_show_list`, `pages_read_engagement` and `pages_manage_posts`. The API checks it with Meta (`/me?fields=id,name,category`), refuses a personal user token, keeps the Page's id and name, and stores the token encrypted. A Page token taken from a long-lived user token does not expire.
- **How:** the API opens an upload session (`/<page>/video_reels`, `upload_phase=start`), uploads the MP4 itself to `rupload.facebook.com`, publishes it with the caption (`upload_phase=finish`, `video_state=PUBLISHED`), and waits up to 15 minutes until Facebook reports it published. It needs no `API_PUBLIC_URL`.
- **Posts:** the API uploads the JPEG to `/<page>/photos` with the caption and hashtags as the message, and keeps the post's link.
- **Limits:** Reels must be 3–90 seconds (ours are 15–60), and a Page can publish 30 reels through the API per 24 hours.

**Failures** (both): the reel or post shows why and a retry button. A post cut off by an API restart is marked failed after 30 minutes. Meta may still have published it, so check Instagram or the Page before you post again. Content cannot be deleted while it is being posted.

## Job Analyzer

Owner, Admin and PM get a **Job Analyzer** page for freelance job posts (Upwork, Contra and others). It is in their menu, and `JOB` over WhatsApp opens it directly (see *Signing in*). The API refuses everyone else (`NAYA_VIEWS.jobs`).

- **Input:** any mix of the job's link, its page text pasted, up to four screenshots (title and description, job info, client info, competition), and fields typed by hand. The goal picks analysis only, analysis plus a proposal, or also the chance of winning. The job is queued in `naya_job_analyses`, at most 10 per workspace. Screenshots are kept in the API's data volume (`NAYA_JOB_DIR`, default `apps/api/data/jobs`) until the record is deleted.
- **Engine:** [`job-worker/`](../job-worker/README.md) runs on the host next to `claude-worker` and claims jobs with the internal token. For a link without pasted text it fetches the page through a reader service (`JOB_WORKER_READER_URL`, default Jina Reader). Claude Code runs with no tools; the screenshots travel inside the message. It reads the fields, scores the job on 100 points (skill 25, portfolio 20, budget 15, clarity 15, client 15, long-term 10), decides APPLY, CONSIDER or SKIP, lists red flags and questions for the client, and drafts the proposal. Fields the PM typed win over what Claude read.
- **Settings:** the page's *Pengaturan* tab holds the profile Claude judges the fit against (experience, rate, portfolio links) and the house rules for a proposal (`naya_job_settings`, one per workspace).
- **Tracking:** each record keeps the proposal actually sent, its status (Draft, Sent, Viewed, Interview, Hired, Rejected / Ghosted), format (A Problem-First, B Portfolio-Led, C Direct Solution or custom), date sent and a tag. *Proposal & Analytics* shows, per period, how many were sent, the interview and hire rates, the A/B result per format and Claude's decisions. It exports JSON and CSV, and imports the standalone Job Analyzer page's JSON export (a record already imported is updated, not added again).

## Cek Laku

Owner, Admin and PM get a **Cek Laku** page (`#/ideas`, `NAYA_VIEWS.ideas`): type an idea and its target market, and a simulated marketing council says how likely it is to sell. The results can be searched and filtered by category (likely to sell, validate first, hard to sell, and in progress or failed while there are any); below 1024px they come first and the form opens in a dialog.

- **Queue:** `naya_idea_checks`, at most 5 waiting or running per workspace. A check that failed or finished can be run again. One left running for over 20 minutes (the daemon died) is failed the next time anyone opens the page or the daemon polls.
- **From WhatsApp:** Owner, Admin and PM can send `CEK LAKU [idea]` to the bot, as text, or as a photo, PDF or Word file (`.docx`) with or without more text in the caption; while the conversation is open, files need no caption. Claude reads a PDF whole, scans included (8 MB at most, the newest two per turn); of a Word file only the text is read, up to 20,000 characters (`lib/docx.ts`). Files sent outside a Cek Laku are ignored, as before. Naya gathers the idea and its target market in the same kind of conversation as `TUGAS` (kind `ceklaku` in `naya_discussions`), asks for the target market when it is missing, and shows both as they will be sent. `KIRIM` queues them, `BATAL` drops them. The council does not see the photos or documents; Naya writes what matters in them into the idea. When the check ends, also after a *Cek ulang*, the sender gets the score, the summary and a sign-in link to the report (`#/ideas/<id>`) on WhatsApp (`idea-notice.ts`).
- **Engine:** [`claude-worker/discuss.py`](../claude-worker/README.md#cek-laku) on the host long-polls `GET /naya/ideas/next` with the internal token and runs Claude Code with the vendored `marketing-council` skill. Claude may search and read the web for market evidence, and has no shell or files.
- **Result:** a score of 0–100, the sum of five aspects each with its reason (demand 30, difference from competitors 20, ability to pay 15, margin per sale 20, reach 15; held at 44 when one aspect is in its lowest band), with its verdict (70+ *Berpotensi laku*, 45–69 *Perlu validasi*, below *Sulit laku*), a short summary, the seated advisors, and the full session: a competitor map, the unit economics of one sale (estimates marked), each advisor's take, where they disagree, and the chair's validation steps. The advisors are simulated from their published work; the report says so.

## Panduan Brand

A workspace keeps any number of brands in `naya_brands` (its own, and its clients'), on the **Panduan Brand** page (formerly *Brand Bible*). Owner, Admin and PM create and edit them, so a PM can set up the brands of their clients; Manager reads them (`NAYA_VIEWS.brands`). Each brand has the sections of the design (*13 · Pengaturan — Brand Bible*): identity (legal name, brand name, tagline, positioning), voice (formal–santai, teknis–awam, hangat–lugas, default language, how clients are addressed, a sample of writing the brand likes), services and industries, required and banned words, claims with their source and status (*Boleh dipakai*, *Butuh bukti*, *Per klien*), visual assets (colours, fonts, logo link, notes), and links to legal papers and the portfolio. The page shows how complete a brand is and what is missing, and *Pratinjau prompt AI* shows exactly what the agents read. One brand can be the default.

- **Instruksi ke Naya:** pick a brand (the default is preselected). The API adds a line `Brand: <name> [brand:<id>]` to the task. `claude-worker` reads it, fetches the bible from `GET /naya/brands/<id>/prompt` with the internal token, and puts it in the system prompt. Subtasks get the same line when a task is split, and a card continued to design or development finds it on the card it continues.
- **Konten:** pick a brand for a blog, post or reel (`naya_videos.brand_id`). The claim hands the bible to `video-worker`, which adds it to Claude's prompt.
- **What the bible enforces:** the brand's voice and words; only claims marked *Boleh dipakai* (with none, no numbers, client names or testimonials); its colours, fonts and notes in designed images and reels. The workers have no internet, so a logo link is passed on as text, not fetched.

## The team in the office

People on the team (daily's standup targets) get an avatar next to the agents, with an ID lanyard. It follows their standup for today (their shift's date), from `GET /naya/team`:
- **No standup yet:** not in the office. The HUD's *Tim hadir* counts them as *belum standup*.
- **Standup sent:** at a desk, working. The speech bubble shows the first item of the plan.
- **Plan is only exploration or standby** (e.g. "Standby", "Eksplorasi Three.js", "Belum ada task"): *Standby*, santai around the office like an idle agent. One real task in the plan is enough to sit at a desk.
- **Checked out** (or the checkout was missed): *Istirahat*, in bed upstairs.

Clicking the avatar shows today's work as a small kanban: *Dikerjakan* (each line of the plan), *Selesai* (each line of the checkout's done answer; a plan item it mentions moves here) and *Kendala* (the blockers). Everyone who can open Naya sees it; phone numbers are not sent.

## Isolation

- The `hermes` container is only on the Docker network `agents`.
  - It cannot reach Postgres, Redis, the Docker socket, WhatsApp sessions or daily's `.env`.
  - It does have the internet (web research, browser).
- The agents read daily over MCP, with a token per agent: Pengaturan › AI › *Token MCP agent*.
  - `mcp:read`: projects, team, standups, reports, idle members and leads. No fees, no phone numbers.
  - `ops:read` and `ops:restart` (Owner only, for the `ops` agent): status and redacted logs of `OPS_SERVICES`, and restarting one of them. Every restart is audited and sent to Owners and Admins on WhatsApp.
- Hermes is one team for the whole server, so only the workspace in `OPERATOR_WORKSPACE_ID` reaches it (the Kanban, chat and checklist routes) and may hold ops tokens. Other workspaces, such as Google sign-ups, get a 403. In production an empty `OPERATOR_WORKSPACE_ID` lets no workspace in.
- The Docker proxy (`docker-socket-proxy`) allows only container reads and restarts, and only the `api` container can reach it (network `ops`).

## First deploy

1. **`.env` on the VPS:**
   ```bash
   NAYA_WEB_URL=https://naya.digdaya.co
   BRIDGE_TOKEN=<openssl rand -hex 32>
   OPS_SERVICES=api,web,worker,naya
   OPERATOR_WORKSPACE_ID=<the id of the workspace that runs this server>
   OPS_COMPOSE_PROJECT=<the compose project name, usually the folder name: team-assistant>
   NAYA_PORT=3001
   # HERMES_UID/HERMES_GID: only if you mount hermes-data from a host folder
   ```
   GitHub repository variables:
   - `VITE_DAILY_URL=https://daily.digdaya.co` (Naya links back to it)
   - `VITE_API_URL` (already set, shared by both apps)

2. **Caddy:**
   ```caddy
   naya.digdaya.co {
     encode zstd gzip
     reverse_proxy 127.0.0.1:3001
   }
   ```
   The API's own block needs no change. Chat streams (SSE) pass through Caddy as they are.

3. **Deploy** (push to `main`): the workflow builds `naya` and `hermes`, and pulls `docker-socket-proxy`.

4. **Set up Hermes once**. Everything lands in the `hermes-data` volume:
   ```bash
   compose="docker compose -f docker-compose.prod.yml"
   $compose exec hermes hermes setup            # model + key (paid Gemini API key recommended)
   $compose exec hermes hermes profile create naya    --description "Lead: plans work, splits instructions, checks results"
   $compose exec hermes hermes profile create sales   --description "Leads, prospect research, outreach drafts"
   $compose exec hermes hermes profile create design  --description "UI/UX trends, briefs, moodboards"
   $compose exec hermes hermes profile create content --description "Blog SEO, case studies, social posts, video scripts"
   $compose exec hermes hermes profile create ops     --description "Watches the app's services; restarts when stuck"
   $compose exec hermes hermes config set kanban.orchestrator_profile naya
   $compose exec hermes hermes config set kanban.review_dispatch false   # and with -p <profile> for each profile
   ```
   - Web search: run `hermes tools` in the container and choose Tavily, Firecrawl or Exa with a key. The keyless tier works, but with limits.
   - The `ops` profile gets no web tools.

5. **API server per profile** (chat from Naya). In each profile's `.env` inside the volume (`/opt/data/.env` for `default`, `/opt/data/profiles/<name>/.env` for the others):
   ```bash
   API_SERVER_ENABLED=true
   API_SERVER_KEY=<openssl rand -hex 24>
   ```
   One listener serves every profile, at `/p/<profile>/v1` (multiplexing is on by default). Then run `$compose restart hermes`.

6. **Register the agents in daily** (Pengaturan › AI › *Agent Naya*):
   - Profile name, display name, its `API_SERVER_KEY`, and which roles may chat.
   - Mark `naya` as **lead**; it answers *Tanya Naya*.

7. **MCP for the agents.** Create a token per profile in daily (`mcp:read`; for `ops` also `ops:read`/`ops:restart`), then in the profile's `config.yaml`:
   ```yaml
   mcp_servers:
     daily:
       url: https://<api-host>/mcp
       headers:
         Authorization: "Bearer ta_agent_…"
   ```
   The agents reach the API by its public URL. `http://api:4000/mcp` also works from the container, because `api` is on the `agents` network.

8. **Backups.** Back up the `hermes-data` volume nightly. The simplest way is a Hermes cron job on the `ops` profile that commits `/opt/data` (without `.env` files and `*.db`) to a private git repo. Alternatively, snapshot the volume from the host.

## Signing in

- **daily → Naya:** **Naya ↗** in the dashboard header opens Naya already signed in. It uses a one-time link that is valid for a minute.
- **Directly:** *Masuk dengan Google* on naya.digdaya.co uses the same Google login as daily.
- **Phone:** send `NAYA` to the WhatsApp bot to get a one-time link, valid for 10 minutes.
- **Instructions:** send `TUGAS <judul>` (Owner, Admin and PM). The reply and the later notices link straight to the card (see *Instructing over WhatsApp*).
- **Cek Laku:** send `CEK LAKU <ide>` (Owner, Admin and PM); the outcome comes back with a link to its report.
- **Job Analyzer:** send `JOB` to the WhatsApp bot for a one-time link (10 minutes) straight into Job Analyzer, for Owner, Admin and PM.
- **From a handover:** every card link in a WhatsApp handover or reminder signs its PIC in and opens that card (`#login=<code>&next=/my-tasks/<board>/<id>`). The link is made for that person, can be used once, and lasts 12 hours. After that, `NAYA` gets a fresh one.
- **Team members need no invite.** Their WhatsApp number already identifies them. The first time a member gets a link (a handover or `NAYA`), Naya makes them a daily account with the Employee role and links it to their employee record (`employees.user_id`). It has a placeholder email `wa.<number>.<workspace>@naya.invalid` (`apps/api/src/modules/naya/accounts.ts`). A member whose position (*Posisi*) is **PM & Sales** gets the PM role instead, and an account made earlier as Employee is raised to PM on the next link once the position changes. Nothing else moves a role automatically: a role set in Settings › Users, and Google accounts, are left alone. An admin can raise the role or deactivate it in Settings › Users, or still invite the member's Google email.
- **One person, one account:** when someone has both a Google account (invited by email, e.g. a PM) and a member record (their WhatsApp number), link the two in Settings › Users (*Nomor WhatsApp (anggota)*). WhatsApp links (`NAYA`, `JOB`, handovers) then sign into that Google account, with its role, and the account Naya made from their number earlier is turned off. The Owner may link any account; an Admin their own and those below Admin.
- **Signing out:** *Keluar* signs this browser out.
  - The session is daily's JWT, which lasts 7 days.
  - Deactivating someone in daily blocks them right away.

## Local development

**With Hermes installed on your machine** (the usual case): `bun run dev` starts everything.
- `api`, `web` (:3000), `worker` and `agents` as before.
- `naya` (:3001).
- `hermes-bridge` (127.0.0.1:8700). It reads your own `hermes` CLI and `~/.hermes`.

No Docker is needed for Hermes. `.env`:
```bash
NAYA_WEB_URL=http://localhost:3001
HERMES_BRIDGE_URL=http://localhost:8700
HERMES_API_URL=http://localhost:8642      # chat: your Hermes API server
BRIDGE_TOKEN=<any 16+ characters>
DOCKER_PROXY_URL=http://localhost:2375     # only for the ops tools (see below)
```

Chat: in `~/.hermes/.env` set the following, then restart the gateway (`hermes gateway restart`):
```bash
API_SERVER_ENABLED=true
API_SERVER_KEY=<a key>
```
Then register the profile (e.g. `default`) in daily › Pengaturan › AI › *Agent Naya* with that key, and allow your role to chat.

Ops tools: these are optional in development. Run the Docker proxy alone:
```bash
docker compose --profile agents up docker-socket-proxy
```

**Hermes in Docker instead:**
```bash
docker compose --profile agents up hermes docker-socket-proxy
```
- Its ports 8700 and 8642 clash with a host Hermes, so stop one of them first.
- Set it up as in steps 4–7 above, with `docker compose exec hermes …`.

Tests:
- `bun test` in `apps/api` and in `apps/hermes-bridge` (the Hermes CLI is faked).
- `vitest` in `apps/naya`.
- CI does not run Hermes.

**Without an API (design review):** `cd apps/naya && bun run dev:mock` serves Naya on :3001 with sample
data drawn in the browser: no daily API, database, Docker or Hermes. Its personas, scenarios, frozen clock
and control panel are described in `apps/naya/mock/README.md`. The harness lives in `apps/naya/mock` and
is never part of the app's bundle.

## Upgrading Hermes

Bump the tag and digest in `docker/hermes.Dockerfile` together. Use the `stable` tag's version from
Docker Hub (`nousresearch/hermes-agent`), then deploy. The data in `hermes-data` is kept.
