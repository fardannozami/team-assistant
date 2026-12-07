/**
 * Naya's hybrid flow: the checklist gate on cards the AI hands over, Tugas Saya and the WhatsApp
 * handoff and reminder messages, instructions over WhatsApp (TUGAS) and what their instructor hears back.
 */
import { describe, expect, test } from "bun:test";
import { HERMES_PROFILE, NAYA_ROSTER, nayaSees, ROSTER_FALLBACK, nayaChecklistDecisionSchema, nayaGroupOf, nayaInstructionSchema, nayaLeadOf, nayaNextStep, nayaPoolOf, rosterAgent } from "@repo/shared";
import { cardOutcome, continuation, handoffNote, inboxEntries, nextPlan, planned, seedItems, STALE_MS } from "./modules/naya/checklist.js";
import { mostAvailable, type Member } from "./modules/naya/members.js";
import { cardPath, creatorNoticeText, expandTeams, noticeText, planCreatorNotices, planNotices } from "./modules/naya/notify.js";
import { brandKey, isTugasKeyword, parseTugas } from "./modules/naya/wa-instruct.js";
import { answerText, discussionCommand, passesThrough, pickBrand, splitBrand, turnPrompt } from "./modules/naya/discussions.js";
import { whatsappEmail } from "./modules/naya/accounts.js";
import { NEXT_PATH } from "./modules/auth/login-links.js";

const HOUR = 60 * 60 * 1000;

describe("checklist gate", () => {
  test("the card waits while anyone is still checking", () => {
    expect(cardOutcome([])).toBe("wait");
    expect(cardOutcome(["done", "in_progress"])).toBe("wait");
    expect(cardOutcome(["feedback", "in_progress"])).toBe("wait");
  });

  test("all Selesai completes it; a rejection outweighs feedback", () => {
    expect(cardOutcome(["done", "done"])).toBe("approve");
    expect(cardOutcome(["done", "feedback"])).toBe("changes");
    expect(cardOutcome(["feedback", "rejected", "done"])).toBe("reject");
  });

  test("the agent gets every item that needs work, with its version and the note", () => {
    const note = handoffNote([
      { title: "Riset pasar", status: "done", note: null, version: 1 },
      { title: "Draf PRD", status: "feedback", note: "Tambah acceptance criteria", version: 2 },
      { title: "Daftar layar", status: "rejected", note: "Bukan untuk klien ini", version: 1 },
    ]);
    expect(note).toBe("- Feedback · Draf PRD (v2): Tambah acceptance criteria\n- Ditolak · Daftar layar (v1): Bukan untuk klien ini");
  });

  test("one item per subtask result, then the card's own result", () => {
    expect(seedItems({ title: "PRD aplikasi kasir" }, [])).toEqual([{ title: "PRD aplikasi kasir", sourceTaskId: null }]);
    expect(seedItems({ title: "PRD" }, [{ id: "t1", title: "Riset" }, { id: "t2" }])).toEqual([
      { title: "Riset", sourceTaskId: "t1" },
      { title: "t2", sourceTaskId: "t2" },
      { title: "Hasil akhir: PRD", sourceTaskId: null },
    ]);
  });

  test("feedback and rejections need a note; Selesai does not", () => {
    expect(nayaChecklistDecisionSchema.safeParse({ status: "done" }).success).toBe(true);
    expect(nayaChecklistDecisionSchema.safeParse({ status: "feedback" }).success).toBe(false);
    expect(nayaChecklistDecisionSchema.safeParse({ status: "rejected", note: "  " }).success).toBe(false);
    expect(nayaChecklistDecisionSchema.safeParse({ status: "rejected", note: "Salah klien" }).success).toBe(true);
  });
});

describe("tugas saya", () => {
  const now = Date.UTC(2026, 10, 25, 12);
  const at = (hoursAgo: number) => new Date(now - hoursAgo * HOUR);
  const tasks = [
    { id: "a", title: "PRD kasir", status: "review", board: "default" },
    { id: "b", title: "Wireframe", status: "review", board: "default" },
    { id: "c", title: "Baru diserahkan", status: "review", board: "default" },
  ];
  const item = (taskId: string, picEmployeeId: string | null, status: string, hoursAgo: number) => ({ board: "default", taskId, picEmployeeId, status, handedAt: at(hoursAgo), updatedAt: at(hoursAgo) });

  test("lists my items still being checked, overdue first", () => {
    const entries = inboxEntries(
      tasks,
      [{ board: "default", taskId: "c", picEmployeeId: "me", updatedAt: at(1) }],
      [item("a", "me", "in_progress", 2), item("a", "me", "done", 3), item("b", "me", "in_progress", 50), item("b", "other", "in_progress", 50)],
      "me",
      false,
      now,
    );
    expect(entries.map((entry) => [entry.id, entry.pending, entry.total, entry.stale])).toEqual([
      ["b", 1, 2, true],
      ["c", 0, 0, false],
      ["a", 1, 2, false],
    ]);
  });

  test("items without a PIC wait on reviewers only", () => {
    const items = [item("a", null, "in_progress", 1)];
    expect(inboxEntries(tasks.slice(0, 1), [], items, "me", false, now)).toEqual([]);
    expect(inboxEntries(tasks.slice(0, 1), [], items, "me", true, now)).toHaveLength(1);
  });

  test("items without a PIC on a whole-team card wait on that team, not on every reviewer", () => {
    const cards = [{ board: "default", taskId: "a", picEmployeeId: null, picGroup: "development", updatedAt: at(1) }];
    const items = [item("a", null, "in_progress", 1)];
    expect(inboxEntries(tasks.slice(0, 1), cards, items, "me", false, now, "development")).toHaveLength(1);
    expect(inboxEntries(tasks.slice(0, 1), cards, items, "me", true, now, "design")).toEqual([]);
  });

  test("a card whose items are all decided by me drops out", () => {
    expect(inboxEntries(tasks.slice(0, 1), [], [item("a", "me", "done", 1)], "me", true, now)).toEqual([]);
  });
});

describe("whatsapp handoff", () => {
  const now = Date.UTC(2026, 10, 25, 12);
  const row = (id: string, taskId: string, pic: string | null, handedHoursAgo: number | null, remindedHoursAgo: number | null = null, version = 1) => ({
    id,
    board: "default",
    taskId,
    picEmployeeId: pic,
    version,
    handedAt: handedHoursAgo === null ? null : new Date(now - handedHoursAgo * HOUR),
    remindedAt: remindedHoursAgo === null ? null : new Date(now - remindedHoursAgo * HOUR),
  });
  const titles = new Map([["default:a", "PRD kasir"], ["default:b", "Wireframe"]]);

  test("new handoffs are grouped per person and card; overdue ones are nudged once a day", () => {
    const plan = planNotices(
      [
        row("1", "a", "budi", null),
        row("2", "a", "budi", null, null, 2),
        row("3", "b", "budi", 50),
        row("4", "b", "sari", 50, 2),
        row("5", "b", "sari", 10),
        row("6", "a", null, null),
      ],
      titles,
      now,
    );
    expect(plan.handoff).toEqual([{ pic: "budi", ids: ["1", "2"], cards: [{ board: "default", taskId: "a", title: "PRD kasir", items: 2, version: 2 }] }]);
    expect(plan.reminder).toEqual([{ pic: "budi", ids: ["3"], cards: [{ board: "default", taskId: "b", title: "Wireframe", items: 1, version: 1 }] }]);
    expect(STALE_MS).toBe(48 * HOUR);
  });

  test("a whole-team card reaches everyone in that team", () => {
    const pools = new Map<string, string | null>([["budi", "development"], ["sari", "development"], ["dina", "design"]]);
    const expanded = expandTeams([row("1", "a", null, null), row("2", "b", null, null), row("3", "a", "dina", null)], new Map([["default:a", "development"]]), pools);
    expect(expanded.map((item) => [item.id, item.picEmployeeId])).toEqual([["1", "budi"], ["1", "sari"], ["2", null], ["3", "dina"]]);
  });

  test("the message links straight to the card", () => {
    const previous = process.env.NAYA_WEB_URL;
    process.env.NAYA_WEB_URL = "https://naya.digdaya.co/";
    try {
      const text = noticeText("handoff", [{ board: "default", taskId: "t_9", title: "PRD kasir", items: 2, version: 2 }]);
      expect(text).toContain("1 kartu selesai dikerjakan AI");
      expect(text).toContain("• PRD kasir (2 item · v2)\n  https://naya.digdaya.co/#/my-tasks/default/t_9");
      expect(noticeText("reminder", [{ board: "default", taskId: "t_9", title: "PRD", items: 1, version: 1 }])).toContain("lebih dari 48 jam");
    } finally {
      process.env.NAYA_WEB_URL = previous;
    }
  });
});

describe("agent roster", () => {
  test("every code is a usable Hermes assignee, once", () => {
    const codes = NAYA_ROSTER.map((agent) => agent.code);
    expect(new Set(codes).size).toBe(codes.length);
    for (const code of codes) expect(code).toMatch(HERMES_PROFILE);
  });

  test("agents the splitter may pick have a contract; the others say why they are off", () => {
    for (const agent of NAYA_ROSTER) {
      if (agent.available) expect(agent.prompt.length).toBeGreaterThan(40);
      else expect(agent.reason).toBeTruthy();
      expect(agent.pic).toBeTruthy();
    }
    expect(rosterAgent(ROSTER_FALLBACK)?.available).toBe(true);
    expect(rosterAgent("naya-2b")?.label).toBe("2B");
  });
});

describe("who picks up a card", () => {
  const member = (name: string, lead: string | null, presence: Member["presence"], load = 0, team: string | null = null): Member =>
    ({ id: name.toLowerCase(), name, team, lead, pool: nayaPoolOf(lead, team), presence, userId: null, load });

  test("a member's position decides the pool; the team's name only when there is none", () => {
    expect(nayaPoolOf("pm_sales")).toBe("review");
    expect(nayaPoolOf("designer")).toBe("design");
    expect(nayaPoolOf("design")).toBe("design");
    expect(nayaPoolOf("developer", "Sales")).toBe("development");
    expect(nayaPoolOf(null, "UI/UX")).toBe("design");
    expect(nayaPoolOf(null, "Backend")).toBe("development");
    expect(nayaPoolOf(null, "Finance")).toBeNull();
    expect(nayaPoolOf(null, null)).toBeNull();
  });

  test("santai first, then working, then not in yet; never someone who checked out", () => {
    const team = [
      member("Andi", "pm_sales", "working"),
      member("Bela", "pm_sales", "standby", 3),
      member("Caca", "pm_sales", "resting"),
      member("Dina", "designer", "standby"),
    ];
    expect(mostAvailable(team, "review")?.name).toBe("Bela");
    expect(mostAvailable(team.filter((m) => m.name !== "Bela"), "review")?.name).toBe("Andi");
    expect(mostAvailable([member("Caca", "pm_sales", "resting")], "review")).toBeUndefined();
    expect(mostAvailable(team, "development")).toBeUndefined();
  });

  test("between equally available members, the one with less waiting on them", () => {
    const team = [member("Eko", "developer", "working", 4), member("Fani", "developer", "working", 1), member("Gita", "developer", "absent", 0)];
    expect(mostAvailable(team, "development")?.name).toBe("Fani");
  });

  test("a card in review is suggested to the most available designer or developer", () => {
    expect(nayaNextStep({ title: "Microcopy onboarding", assignee: "naya-3b" })).toBe("design");
    expect(nayaNextStep({ title: "Wireframe dashboard", assignee: "naya-3c" })).toBe("development");
    expect(nayaNextStep({ title: "Desain landing page" })).toBe("design");
    expect(nayaNextStep({ title: "PRD aplikasi kasir", assignee: "naya-2b" })).toBe("development");
    expect(nayaNextStep({ title: "Draf ice-breaker", assignee: "naya-1c" })).toBe("none");
    expect(nayaNextStep({ title: "Ringkas notulen rapat", assignee: "claude" })).toBe("none");
    expect(nextPlan("none", null, [member("Eko", "developer", "standby", 0)])).toEqual({ step: "none", pic: null, suggested: null });
    const team = [member("Dina", "designer", "working", 0), member("Eko", "developer", "working", 0), member("Fani", "developer", "standby", 3)];
    expect(nextPlan("development", null, team).suggested?.name).toBe("Fani");
    expect(nextPlan("development", "eko", team)).toEqual({ step: "development", pic: "eko", suggested: { id: "eko", name: "Eko", presence: "working" } });
    expect(nextPlan("design", null, [])).toEqual({ step: "design", pic: null, suggested: null });
  });

  test("only a first-round card not yet continued has a plan; leads are design or development", () => {
    const card = { nextStep: null, continuesFrom: null, continuedTo: null };
    expect(planned("review", card)).toBe(true);
    expect(planned("running", card)).toBe(false);
    expect(planned("review", { ...card, continuesFrom: "7" })).toBe(false);
    expect(planned("done", { ...card, continuedTo: "9" })).toBe(false);
    expect([nayaLeadOf("design"), nayaLeadOf("development"), nayaLeadOf("developer"), nayaLeadOf(null)]).toEqual(["design", "development", null, null]);
  });

  test("instructions default to an automatic sales/PM reviewer", () => {
    expect(nayaInstructionSchema.parse({ title: "Cari prospek" }).pic).toBe("auto");
    expect(nayaInstructionSchema.safeParse({ title: "x", pic: "budi" }).success).toBe(false);
    expect(nayaInstructionSchema.parse({ title: "x", pic: "all:development" }).pic).toBe("all:development");
    expect(nayaGroupOf("all:design")).toBe("design");
    expect(nayaGroupOf("auto")).toBeNull();
  });

  test("a reviewed card continues to the design or PRD agent, with the reviewer's note", () => {
    const design = continuation("design", "Aplikasi kasir", "Fokus mobile");
    expect(design.assignee).toBe("naya-3a");
    expect(design.title).toBe("Design requirement: Aplikasi kasir");
    expect(design.body).toContain("Catatan dari reviewer: Fokus mobile");
    const dev = continuation("development", "Aplikasi kasir");
    expect(dev.assignee).toBe("naya-2b");
    expect(dev.body).toContain("acceptance criteria");
    expect(rosterAgent(design.assignee)?.available && rosterAgent(dev.assignee)?.available).toBe(true);
  });
});

describe("signing in from WhatsApp", () => {
  test("an account made from a number has a placeholder email, distinct per workspace", () => {
    const a = whatsappEmail("0812-3456-7890", "9864c638-5d06-4768-9f6d-4a18880ee152");
    expect(a).toBe("wa.081234567890.9864c6385d06@naya.invalid");
    expect(whatsappEmail("0812-3456-7890", "3eab9caf-e9fb-4679-b32f-ed754784b2d3")).not.toBe(a);
  });

  test("a link opens only a page of Naya", () => {
    expect(NEXT_PATH.test(cardPath("default", "t_9"))).toBe(true);
    for (const bad of ["//evil.example", "https://evil.example", "/x?y=1", "/a b", "my-tasks"]) expect(NEXT_PATH.test(bad)).toBe(false);
  });

  test("the handover message carries each card's own sign-in link and says how long it lasts", () => {
    const text = noticeText("handoff", [{ board: "default", taskId: "t_9", title: "PRD kasir", items: 1, version: 1, link: "https://naya.digdaya.co/#login=ta_login_x&next=%2Fmy-tasks%2Fdefault%2Ft_9" }]);
    expect(text).toContain("#login=ta_login_x&next=");
    expect(text).toContain("berlaku 12 jam");
    expect(noticeText("handoff", [{ board: "default", taskId: "t_9", title: "PRD", items: 1, version: 1 }])).not.toContain("berlaku 12 jam");
  });
});

describe("what each role sees (blueprint access matrix)", () => {
  test("those who run the team see every page and every card; employees only the office, their tasks and settings", () => {
    for (const role of ["Owner", "Admin", "Manager", "PM"]) {
      for (const view of ["allTasks", "agents", "calendar", "usage"] as const) expect(nayaSees(role, view)).toBe(true);
    }
    for (const view of ["allTasks", "agents", "calendar", "usage"] as const) {
      expect(nayaSees("Employee", view)).toBe(false);
      expect(nayaSees(null, view)).toBe(false);
    }
  });
});

describe("instructions over WhatsApp (TUGAS)", () => {
  test("the keyword, alone or with an instruction", () => {
    expect(isTugasKeyword("TUGAS")).toBe(true);
    expect(isTugasKeyword("tugas: buat desain")).toBe(true);
    expect(isTugasKeyword("Tugas buat desain")).toBe(true);
    expect(isTugasKeyword("TUGASKU sudah selesai")).toBe(false);
    expect(isTugasKeyword("ada tugas baru")).toBe(false);
    expect(parseTugas("TUGAS")).toBeNull();
    expect(parseTugas("TUGAS\n#Digdaya")).toBeNull();
  });

  test("first line is the title, the rest the details, a #line the brand", () => {
    expect(parseTugas("TUGAS Buat 3 desain feed promo\nWarna cerah\nCTA konsultasi\n#Klien Retail")).toEqual({ title: "Buat 3 desain feed promo", body: "Warna cerah\nCTA konsultasi", brand: "Klien Retail" });
    expect(parseTugas("tugas:\n\nRiset kompetitor")).toEqual({ title: "Riset kompetitor", brand: undefined });
    expect(parseTugas("TUGAS Riset\n#tanpa")!.brand).toBeNull();
    // A Markdown heading stays in the details.
    expect(parseTugas("TUGAS Riset\n# Tujuan\nPahami pasar")).toEqual({ title: "Riset", body: "# Tujuan\nPahami pasar", brand: undefined });
    expect(brandKey("Klien-Retail")).toBe(brandKey("klien retail"));
  });

  test("a long first line is shortened, and kept whole in the details", () => {
    const long = "a".repeat(250);
    const parsed = parseTugas(`TUGAS ${long}\nlagi`)!;
    expect(parsed.title.length).toBeLessThanOrEqual(200);
    expect(parsed.body).toBe(`${long}\nlagi`);
  });
});

describe("the instructor hears back", () => {
  const cards = [
    { id: "a", key: "default:t1", creatorNotice: null },
    { id: "b", key: "default:t2", creatorNotice: "review" },
    { id: "c", key: "default:t3", creatorNotice: "review" },
    { id: "d", key: "default:t4", creatorNotice: "done" },
    { id: "e", key: "default:t5", creatorNotice: "off" },
    { id: "f", key: "default:t6", creatorNotice: null },
  ];
  const statuses = new Map([["default:t1", "review"], ["default:t2", "done"], ["default:t3", "running"], ["default:t4", "done"], ["default:t5", "review"], ["default:t6", "running"]]);

  test("once when the AI is done, once when approved; a revision is announced again; older cards never", () => {
    expect(planCreatorNotices(cards, statuses)).toEqual({
      send: [{ id: "a", state: "review", from: null }, { id: "b", state: "done", from: "review" }],
      reset: ["c"],
    });
  });

  test("the messages name the reviewers and carry the link", () => {
    const review = creatorNoticeText("review", "Desain feed", ["Rina"], "https://naya.digdaya.co/#login=x");
    expect(review).toContain('"Desain feed" selesai dikerjakan AI dan sedang di-review oleh Rina');
    expect(review).toContain("https://naya.digdaya.co/#login=x");
    expect(creatorNoticeText("review", "Desain", [], null)).toBe('Naya: instruksi Anda "Desain" selesai dikerjakan AI dan menunggu review.');
    expect(creatorNoticeText("done", "Desain", [], null)).toContain("sudah disetujui");
  });
});

describe("talking a TUGAS through", () => {
  test("KIRIM, BATAL and LANJUT; known commands pass through", () => {
    expect(discussionCommand(" kirim ")).toBe("send");
    expect(discussionCommand("Batal.")).toBe("cancel");
    expect(discussionCommand("LANJUT")).toBe("resume");
    expect(discussionCommand("stop")).toBe("cancel");
    expect(discussionCommand("kirim ke klien besok")).toBeNull();
    expect(passesThrough("STANDUP")).toBe(true);
    expect(passesThrough("ubah standup")).toBe(true);
    expect(passesThrough("MENU")).toBe(true);
    expect(passesThrough("report today")).toBe(true);
    expect(passesThrough("report penjualan bulan ini dibuat per minggu")).toBe(false);
  });

  test("a #Brand line inside a discussion", () => {
    expect(splitBrand("ukuran 4:5\n#Klien Retail")).toEqual({ text: "ukuran 4:5", brand: "Klien Retail" });
    expect(splitBrand("#tanpa")).toEqual({ text: "", brand: null });
    const brands = [{ id: "b1", name: "Klien Retail", isDefault: false }];
    expect(pickBrand(brands, "klien-retail")).toEqual({ brandId: "b1" });
    expect(pickBrand(brands, undefined)).toEqual({});
    expect(pickBrand(brands, "Lain").error).toContain("Brand yang ada: Klien Retail");
  });

  test("the brief shown is the one KIRIM sends; a long talk keeps its newest part", () => {
    const text = answerText("Siap.", { title: "3 feed promo", body: "Diskon 30%" }, "Digdaya", true);
    expect(text).toContain("*3 feed promo*\nBrand: Digdaya · PIC review: otomatis\n\nDiskon 30%");
    expect(text).toContain("*KIRIM* untuk eksekusi");
    expect(answerText("?", { title: "t", body: "b" }, null, false)).toContain("Masih ada yang bisa dilengkapi");
    const long = Array.from({ length: 50 }, (_, i) => ({ role: "user" as const, text: `${i} ${"x".repeat(1000)}`, at: "" }));
    const prompt = turnPrompt(long, null);
    expect(prompt).toContain("[Orang] 49 ");
    expect(prompt).not.toContain("[Orang] 0 ");
    expect(prompt).toContain("<current_brief>belum ada</current_brief>");
  });
});
