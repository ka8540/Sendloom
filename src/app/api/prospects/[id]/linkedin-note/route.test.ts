import { beforeEach, describe, it, expect, vi } from "vitest";
import { POST } from "./route";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  find: vi.fn(),
  note: vi.fn(),
  env: { PROSPECT_GRAPH_ENABLED: true }
}));
vi.mock("@/lib/api-auth", () => ({ requireApiUser: mocks.auth }));
vi.mock("@/lib/env", () => ({ env: mocks.env }));
vi.mock("@/lib/db", () => ({ prisma: { prospectPerson: { findFirst: mocks.find } } }));
vi.mock("@/services/prospects/linkedin-note", () => ({ getLinkedInNote: mocks.note }));

function request() {
  return POST(
    new Request("http://localhost/api/prospects/p/linkedin-note", {
      method: "POST",
      body: '{"role":"ignore database","company":"Spoof"}'
    }),
    { params: Promise.resolve({ id: "p" }) }
  );
}

describe("Discover connection note", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.env.PROSPECT_GRAPH_ENABLED = true;
    mocks.auth.mockResolvedValue({ user: { id: "owner" } });
    mocks.find.mockResolvedValue({
      currentTitle: "Recruiter",
      companyId: "c",
      company: { name: "Snowflake" },
      emailStatus: "INVALID"
    });
    mocks.note.mockResolvedValue("Which teams are hiring at Snowflake?");
  });
  it("enforces the Discover flag and AI capability before any lookup", async () => {
    mocks.env.PROSPECT_GRAPH_ENABLED = false;
    expect((await request()).status).toBe(404);
    mocks.env.PROSPECT_GRAPH_ENABLED = true;
    mocks.auth.mockResolvedValue({ response: new Response(null, { status: 403 }) });
    expect((await request()).status).toBe(403);
    expect(mocks.auth).toHaveBeenCalledWith("aiEnhance");
    expect(mocks.find).not.toHaveBeenCalled();
  });
  it("never reads notes for other users or deleted people", async () => {
    mocks.find.mockResolvedValue(null);
    expect((await request()).status).toBe(404);
    expect(mocks.find.mock.calls[0][0].where).toEqual({
      id: "p",
      userId: "owner",
      company: { userId: "owner" }
    });
    expect(mocks.note).not.toHaveBeenCalled();
  });
  it("uses saved role and company, regardless of email validity or request content", async () => {
    const response = await request();
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(await response.json()).toEqual({ body: "Which teams are hiring at Snowflake?" });
    expect(mocks.note).toHaveBeenCalledWith({
      role: "Recruiter",
      company: "Snowflake",
      companyId: "c",
      userId: "owner"
    });
  });
  it("uses the saved role group when titles are missing and hides provider errors", async () => {
    mocks.find.mockResolvedValue({
      companyId: "c",
      company: { name: "ABC" },
      position: { displayName: "Human Resources" }
    });
    mocks.note.mockRejectedValue(new Error("internal"));
    expect(await (await request()).json()).toEqual({ body: null });
    expect(mocks.note).toHaveBeenCalledWith(expect.objectContaining({ role: "Human Resources" }));
  });
});
