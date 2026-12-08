/**
 * Onboarding over WhatsApp: what each role is told, and the sending, one member after another.
 * The sending needs a migrated, disposable database:
 *
 *   TEST_DATABASE_URL=postgres://.../ta_test bun test src/onboarding.test.ts
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { onboardingGroup, onboardingText, type OnboardingFeatures } from "./modules/employees/onboarding.js";

const url = process.env.TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;
process.env.WHATSAPP_SEND_GAP_MS = "0";

const all: OnboardingFeatures = { ai: true, aiForEmployees: true, naya: true, webUrl: "https://app.test/" };

describe("onboarding messages", () => {
  test("each role gets its own group", () => {
    expect(["Owner", "Admin", "PM", "Employee", null].map((role) => onboardingGroup(role))).toEqual(["admin", "admin", "pm", "employee", "employee"]);
    // PM & Sales makes an Employee a PM; Owner and Admin stay admins.
    expect(onboardingGroup("Employee", "pm_sales")).toBe("pm");
    expect(onboardingGroup(null, "pm_sales")).toBe("pm");
    expect(onboardingGroup("Admin", "pm_sales")).toBe("admin");
    expect(onboardingGroup("Employee", "design")).toBe("employee");
  });

  test("an admin hears about managing the team and handing chats to Naya", () => {
    const text = onboardingText("Rois", "Admin", all);
    expect(text).toContain("Halo Rois");
    expect(text).toContain("*Admin*");
    expect(text).toContain("MENU");
    expect(text).not.toContain("Standup harian");
    expect(text).toContain("\"jadikan tugas\"");
    expect(text).toContain("\"buatkan kontennya\"");
    expect(text).toContain("https://app.test/?page=guide");
  });

  test("a PM may send tasks and open Job Analyzer, but not make content", () => {
    const text = onboardingText("Pia", "PM", all);
    expect(text).toContain("TUGAS <judul>");
    expect(text).toContain("JOB");
    expect(text).not.toContain("Konten");
    expect(text).not.toContain("MENU");
  });

  test("an employee gets only their standup and their own tasks", () => {
    const employee = onboardingText("Eko", "Employee", all);
    expect(employee).toContain("STANDUP");
    expect(employee).not.toContain("TUGAS");
    expect(employee).toContain("Tugas Saya");
    // Everyone is told how a DISKUSI starts and stops; only who may instruct hears of KIRIM.
    expect(employee).toContain("Mulai: ketik DISKUSI");
    expect(employee).toContain("Selesai: ketik STOP");
    expect(employee).not.toContain("KIRIM");
    expect(onboardingText("Pia", "PM", all)).toContain("Ketik KIRIM: Naya merangkum");
  });

  test("positions: PM & Sales gets the PM message; designers, developers and leads hear what reaches them", () => {
    const pm = onboardingText("Sari", "Employee", all, "pm_sales");
    expect(pm).toContain("*PM*, posisi *PM & Sales*");
    expect(pm).toContain("TUGAS <judul>");

    const designer = onboardingText("Dina", "Employee", all, "designer");
    expect(designer).toContain("posisi *Designer*");
    expect(designer).toContain("Kartu lanjutan desain");
    expect(designer).not.toContain("mengatur siapa");

    const lead = onboardingText("Lutfi", "Employee", all, "development");
    expect(lead).toContain("posisi *Lead Development*");
    expect(lead).toContain("Kartu lanjutan development");
    expect(lead).toContain("Sebagai Lead Development, kamu bisa mengatur siapa anggota tim development");
    expect(onboardingText("Lutfi", "Employee", { ...all, naya: false }, "development")).not.toContain("Kartu lanjutan");
  });

  test("what is not running here is left out", () => {
    const off = { ...all, ai: false, aiForEmployees: false, naya: false };
    const admin = onboardingText("Rois", "Owner", off);
    expect(admin).not.toContain("Naya");
    expect(admin).not.toContain("asisten AI");
    expect(onboardingText("Pia", "PM", off)).not.toContain("Tim AI Naya");
    expect(onboardingText("Eko", "Employee", { ...all, aiForEmployees: false })).not.toContain("asisten AI");
  });
});

describe.skipIf(!url)("sending the onboarding", () => {
  let db: any;
  let schema: typeof import("@repo/database");
  let workspaceId: string;
  const sent: { jid: string; text: string }[] = [];

  beforeAll(async () => {
    schema = await import("@repo/database");
    db = schema.createDbClient(url!);
    for (const name of ["Owner", "Admin", "Employee", "PM"]) await db.insert(schema.roles).values({ name }).onConflictDoNothing();
    workspaceId = (await schema.createWorkspace(db, { name: "Onboarding test" })).id;
    const { bots } = await import("./modules/whatsapp/bot/state.js");
    bots.set(workspaceId, { workspaceId, sock: { user: { id: "6280000000000:1@s.whatsapp.net" }, sendMessage: async (jid: string, message: { text: string }) => { sent.push({ jid, text: message.text }); } } } as never);
  });

  afterAll(async () => {
    const { bots } = await import("./modules/whatsapp/bot/state.js");
    bots.delete(workspaceId);
    const { eq } = await import("drizzle-orm");
    if (db && workspaceId) await db.delete(schema.workspaces).where(eq(schema.workspaces.id, workspaceId));
  });

  test("every active member gets their role's message, once at a time", async () => {
    const { eq } = await import("drizzle-orm");
    const role = async (name: string) => (await db.select().from(schema.roles).where(eq(schema.roles.name, name)))[0].id;
    await db.insert(schema.employees).values([
      { workspaceId, name: "Rois", phone: "6281600000001", roleId: await role("Admin") },
      { workspaceId, name: "Pia", phone: "6281600000002", roleId: await role("PM") },
      { workspaceId, name: "Eko", phone: "6281600000003", roleId: await role("Employee") },
      { workspaceId, name: "Lama", phone: "6281600000004", roleId: await role("Employee"), isActive: false },
    ]);
    const { sendOnboarding } = await import("./modules/employees/onboarding.js");
    const result = await sendOnboarding(workspaceId, 0);
    expect(result).toEqual({ queued: 3, groups: { admin: 1, pm: 1, employee: 1 }, seconds: 0 });
    await expect(sendOnboarding(workspaceId, 0)).rejects.toThrow("Onboarding masih dikirim");

    for (let i = 0; i < 50 && sent.length < 3; i++) await new Promise((resolve) => setTimeout(resolve, 20));
    expect(sent.map((message) => message.jid)).toEqual(["6281600000003@s.whatsapp.net", "6281600000002@s.whatsapp.net", "6281600000001@s.whatsapp.net"]);
    expect(sent[2]!.text).toContain("*Admin*");
    expect(sent[1]!.text).toContain("*PM*");
  });

  test("a member added (here by the AI assistant) gets the onboarding right away; inactive ones do not", async () => {
    const { eq } = await import("drizzle-orm");
    const { executeTool } = await import("./modules/ai/tools.js");
    const { onboardNewMember } = await import("./modules/employees/onboarding.js");
    const [admin] = await db.select().from(schema.employees).where(eq(schema.employees.phone, "6281600000001"));
    const result = await executeTool("add_employee", { name: "Baru", phone: "6281600000005" }, { workspaceId, employee: admin, roleName: "Admin", actorId: null });
    expect(result.data).toContain("Pesan onboarding dikirim");
    for (let i = 0; i < 50 && !sent.some((message) => message.jid === "6281600000005@s.whatsapp.net"); i++) await new Promise((resolve) => setTimeout(resolve, 20));
    expect(sent.at(-1)).toMatchObject({ jid: "6281600000005@s.whatsapp.net", text: expect.stringContaining("Halo Baru") });

    expect(onboardNewMember(workspaceId, { name: "Lama", phone: "6281600000004", roleName: "Employee", isActive: false })).toBe(false);
  });
});
