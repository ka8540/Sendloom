import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/env", () => ({
  env: {
    MAIL_PROVIDER: "gmail",
    TRACKING_SECRET: "test-only",
    APP_BASE_URL: "https://app.example.org",
    GOOGLE_CLIENT_ID: "google-client-id",
    GOOGLE_CLIENT_SECRET: "google-client-secret"
  }
}));

vi.mock("@/lib/google", () => ({
  GMAIL_API_NOT_ENABLED_ERROR:
    "Gmail API is disabled for this Google Cloud project. Enable gmail.googleapis.com for the project tied to GOOGLE_CLIENT_ID, wait a few minutes, and try again.",
  normalizeGoogleApiErrorMessage: vi.fn((message: string) =>
    message.includes("Gmail API has not been used in project")
      ? "Gmail API is disabled for this Google Cloud project. Enable gmail.googleapis.com for the project tied to GOOGLE_CLIENT_ID, wait a few minutes, and try again."
      : message
  ),
  refreshGoogleAccessToken: vi.fn()
}));

import { readUnsubscribeToken } from "./outreach-unsubscribe";
import { listHtmlToText } from "@/lib/template-list-text";
import { renderTemplateContent } from "@/lib/templates";
import { refreshGoogleAccessToken } from "@/lib/google";
import { getGmailSendFailureDiagnostic } from "@/lib/gmail-errors";
import {
  GMAIL_RECONNECT_ERROR,
  GMAIL_SEND_RATE_LIMIT_USER_ERROR,
  getUserSafeGmailSendError,
  sendEmail
} from "@/lib/provider";
import { GMAIL_API_NOT_ENABLED_ERROR } from "@/lib/google";

const refreshGoogleAccessTokenMock = vi.mocked(refreshGoogleAccessToken);

describe("gmail provider", () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    vi.clearAllMocks();
    global.fetch = vi.fn();
  });

  it("keeps pasted lists in the raw message handed to Gmail", async () => {
    refreshGoogleAccessTokenMock.mockResolvedValue({
      access_token: "access-token",
      expires_in: 3600,
      token_type: "Bearer"
    });
    vi.mocked(global.fetch).mockResolvedValue(Response.json({ id: "gmail-message-id" }));

    const source = "<ul><li>One</li></ul><ol><li>Two</li></ol>";
    const body = listHtmlToText(source)!;
    await sendEmail({
      from: "sender@example.com",
      to: "recipient@example.com",
      subject: "Lists",
      html: renderTemplateContent("PLAIN_TEXT", body),
      sender: { fromEmail: "sender@example.com", oauthRefreshToken: "refresh-token" }
    });

    const payload = JSON.parse(String(vi.mocked(global.fetch).mock.calls[0][1]?.body));
    const mime = Buffer.from(payload.raw, "base64url").toString("utf8");
    expect(mime).toContain(source);
    expect(mime).not.toMatch(/List-Unsubscribe|\/unsubscribe\//i);
  });

  it("sends mail through the Gmail API with a base64url-encoded raw message", async () => {
    refreshGoogleAccessTokenMock.mockResolvedValue({
      access_token: "access-token",
      expires_in: 3600,
      token_type: "Bearer"
    });

    vi.mocked(global.fetch).mockResolvedValue(
      new Response(JSON.stringify({ id: "gmail-message-id" }), {
        status: 200,
        headers: {
          "Content-Type": "application/json"
        }
      })
    );

    const result = await sendEmail({
      from: "Sender Example <sender@example.com>",
      to: "recipient@example.com",
      subject: "Scope migration test",
      html: "<p>Hello from Sendloom</p>",
      attachments: [
        {
          fileName: "hello.txt",
          contentBase64: Buffer.from("hello world").toString("base64"),
          contentType: "text/plain"
        }
      ],
      sender: {
        fromEmail: "sender@example.com",
        oauthRefreshToken: "refresh-token"
      }
    });

    expect(refreshGoogleAccessTokenMock).toHaveBeenCalledWith("refresh-token");
    expect(global.fetch).toHaveBeenCalledTimes(1);

    const [url, request] = vi.mocked(global.fetch).mock.calls[0] ?? [];
    expect(url).toBe("https://gmail.googleapis.com/gmail/v1/users/me/messages/send");
    expect(request?.method).toBe("POST");
    expect(request?.headers).toMatchObject({
      Authorization: "Bearer access-token",
      "Content-Type": "application/json"
    });

    const payload = JSON.parse(String(request?.body)) as { raw: string };
    expect(payload.raw).toMatch(/^[A-Za-z0-9_-]+$/);

    const mimeMessage = Buffer.from(payload.raw, "base64url").toString("utf8");
    expect(mimeMessage).toContain("Subject: Scope migration test");
    expect(mimeMessage).toContain("To: recipient@example.com");
    expect(mimeMessage).toContain("hello.txt");

    // The RFC Message-ID is generated at send time and embedded in the MIME
    // message so later delivery-status notifications can be correlated.
    expect(result.data?.id).toBe("gmail-message-id");
    expect(result.data?.rfcMessageId).toMatch(/^<[^@]+@example\.com>$/);
    expect(mimeMessage).toContain(`Message-ID: ${result.data?.rfcMessageId}`);
  });

  it("surfaces reconnect guidance when the refresh token is no longer valid", async () => {
    refreshGoogleAccessTokenMock.mockRejectedValue(new Error("invalid_grant"));

    await expect(
      sendEmail({
        from: "Sender Example <sender@example.com>",
        to: "recipient@example.com",
        subject: "Reconnect me",
        html: "<p>Hello</p>",
        sender: {
          fromEmail: "sender@example.com",
          oauthRefreshToken: "expired-refresh-token"
        }
      })
    ).rejects.toThrow(GMAIL_RECONNECT_ERROR);
  });

  it("persists submission evidence after preparation and before the Gmail POST", async () => {
    refreshGoogleAccessTokenMock.mockResolvedValue({ access_token: "access-token", expires_in: 3600, token_type: "Bearer" });
    const events: string[] = [];
    vi.mocked(global.fetch).mockImplementation(async () => {
      events.push("gmail-post");
      return new Response(JSON.stringify({ id: "gmail-1" }), { status: 200 });
    });
    await sendEmail({
      from: "Sender <sender@example.com>", to: "recipient@example.com", subject: "Test", html: "<p>Hi</p>",
      sender: { fromEmail: "sender@example.com", oauthRefreshToken: "refresh-token" },
      onSubmissionStart: async () => { events.push("durable-record"); }
    });
    expect(events).toEqual(["durable-record", "gmail-post"]);
  });

  it("never calls Gmail when the durable submission record cannot be written", async () => {
    refreshGoogleAccessTokenMock.mockResolvedValue({ access_token: "access-token", expires_in: 3600, token_type: "Bearer" });
    await expect(sendEmail({
      from: "Sender <sender@example.com>", to: "recipient@example.com", subject: "Test", html: "<p>Hi</p>",
      sender: { fromEmail: "sender@example.com", oauthRefreshToken: "refresh-token" },
      onSubmissionStart: async () => { throw new Error("quota table unavailable"); }
    })).rejects.toThrow("quota table unavailable");
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it("surfaces reconnect guidance when Gmail rejects the token scopes", async () => {
    refreshGoogleAccessTokenMock.mockResolvedValue({
      access_token: "access-token",
      expires_in: 3600,
      token_type: "Bearer"
    });

    vi.mocked(global.fetch).mockResolvedValue(
      new Response(
        JSON.stringify({
          error: {
            code: 403,
            message: "Request had insufficient authentication scopes.",
            status: "PERMISSION_DENIED"
          }
        }),
        {
          status: 403,
          headers: {
            "Content-Type": "application/json"
          }
        }
      )
    );

    await expect(
      sendEmail({
        from: "Sender Example <sender@example.com>",
        to: "recipient@example.com",
        subject: "Reconnect me",
        html: "<p>Hello</p>",
        sender: {
          fromEmail: "sender@example.com",
          oauthRefreshToken: "refresh-token"
        }
      })
    ).rejects.toThrow(GMAIL_RECONNECT_ERROR);
  });

  it("surfaces a clear setup error when the Gmail API is disabled in Google Cloud", async () => {
    refreshGoogleAccessTokenMock.mockResolvedValue({
      access_token: "access-token",
      expires_in: 3600,
      token_type: "Bearer"
    });

    vi.mocked(global.fetch).mockResolvedValue(
      new Response(
        JSON.stringify({
          error: {
            code: 403,
            message:
              "Gmail API has not been used in project 158000912786 before or it is disabled. Enable it by visiting https://console.developers.google.com/apis/api/gmail.googleapis.com/overview?project=158000912786 then retry.",
            status: "PERMISSION_DENIED"
          }
        }),
        {
          status: 403,
          headers: {
            "Content-Type": "application/json"
          }
        }
      )
    );

    await expect(
      sendEmail({
        from: "Sender Example <sender@example.com>",
        to: "recipient@example.com",
        subject: "Enable the API",
        html: "<p>Hello</p>",
        sender: {
          fromEmail: "sender@example.com",
          oauthRefreshToken: "refresh-token"
        }
      })
    ).rejects.toThrow(GMAIL_API_NOT_ENABLED_ERROR);
  });

  it("preserves structured Gmail rate-limit diagnostics without exposing them as user-facing copy", async () => {
    refreshGoogleAccessTokenMock.mockResolvedValue({
      access_token: "access-token",
      expires_in: 3600,
      token_type: "Bearer"
    });

    vi.mocked(global.fetch).mockResolvedValue(
      new Response(
        JSON.stringify({
          error: {
            code: 403,
            message: "User-rate limit exceeded",
            status: "PERMISSION_DENIED",
            errors: [{ reason: "userRateLimitExceeded", message: "User-rate limit exceeded" }]
          }
        }),
        {
          status: 403,
          headers: {
            "Content-Type": "application/json",
            "Retry-After": "90"
          }
        }
      )
    );

    try {
      await sendEmail({
        from: "Sender Example <sender@example.com>",
        to: "recipient@example.com",
        subject: "Slow down",
        html: "<p>Hello</p>",
        sender: {
          fromEmail: "sender@example.com",
          oauthRefreshToken: "refresh-token"
        }
      });
      throw new Error("Expected sendEmail to fail.");
    } catch (error) {
      const diagnostic = getGmailSendFailureDiagnostic(error);
      expect(diagnostic).toMatchObject({
        provider: "gmail",
        httpStatus: 403,
        code: "403",
        status: "PERMISSION_DENIED",
        reason: "userRateLimitExceeded",
        message: "User-rate limit exceeded",
        retryAfterSeconds: 90
      });
      expect(getUserSafeGmailSendError(error, "GMAIL_RATE_LIMITED")).toBe(GMAIL_SEND_RATE_LIMIT_USER_ERROR);
    }
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });
});

describe("Gmail threaded follow-ups", () => {
  afterEach(() => vi.unstubAllEnvs());
  const args = {
    from: "sender@example.com", to: "person@example.com", subject: "Meeting next week",
    html: "<p>Following up</p>", sender: { fromEmail: "sender@example.com", oauthRefreshToken: "test" },
    reply: { messageId: "original" }, onSubmissionStart: vi.fn()
  };
  const original = {
    id: "original", threadId: "thread", labelIds: ["SENT"], payload: { headers: [
      { name: "From", value: "Me <sender@example.com>" }, { name: "To", value: args.to },
      { name: "Message-ID", value: "<original@example.com>" }
    ] }
  };
  beforeEach(() => {
    vi.clearAllMocks();
    refreshGoogleAccessTokenMock.mockResolvedValue({ access_token: "access", expires_in: 3600, token_type: "Bearer" });
  });

  it.each([
    ["INITIAL", "production", "https://app.example.org"],
    ["FOLLOW_UP", "production", "https://app.example.org"],
    ["INITIAL", "preview", "https://sendloom-git-testing.vercel.app"],
    ["FOLLOW_UP", "preview", "https://sendloom-git-testing.vercel.app"]
  ])("sends one matching footer and header pair for %s in %s", async (kind, environment, origin) => {
    vi.stubEnv("VERCEL_ENV", environment);
    vi.stubEnv("VERCEL_BRANCH_URL", "sendloom-git-testing.vercel.app");
    vi.stubEnv("VERCEL_URL", "sendloom-build.vercel.app");
    const reply = kind === "FOLLOW_UP" ? args.reply : undefined;
    if (reply) {
      vi.mocked(fetch).mockResolvedValueOnce(Response.json(original))
        .mockResolvedValueOnce(Response.json({ id: "thread", messages: [original] }));
    }
    vi.mocked(fetch).mockResolvedValueOnce(Response.json({ id: "sent", threadId: "thread" }));
    const outreach = { userId: "owner", campaignId: "sequence" };
    await sendEmail({ ...args, reply, outreach, html: "<html><body>Hi</body></html>" });
    const payload = JSON.parse(String(vi.mocked(fetch).mock.calls.at(-1)?.[1]?.body));
    const mime = Buffer.from(payload.raw, "base64url").toString("utf8");
    const [head, body] = mime.split("\r\n\r\n");
    const headers = head.replace(/\r\n[ \t]+/g, " ");
    const urls = [...headers.matchAll(/^List-Unsubscribe:\s*<([^>]+)>/gmi)];
    expect(urls).toHaveLength(1);
    const url = new URL(urls[0][1]);
    expect(url.origin).toBe(origin);
    expect(url.pathname).toMatch(/^\/unsubscribe\/u1_/);
    expect(readUnsubscribeToken(url.pathname.split("/").pop()!)).toEqual({ ...outreach, email: args.to, kind });
    expect(headers.match(/^List-Unsubscribe-Post: List-Unsubscribe=One-Click$/gmi)).toHaveLength(1);
    expect(body.replace(/=\r\n/g, "").replace(/=3D/g, "=")).toContain('href="' + url.href + '">Unsubscribe</a></p></body>');
    if (reply) {
      expect(payload.threadId).toBe("thread");
      expect(headers).toContain("In-Reply-To: <original@example.com>");
    }
  });

  it("resolves a legacy original and sends one reply with matching subject and both RFC headers", async () => {
    vi.mocked(fetch).mockResolvedValueOnce(Response.json(original))
      .mockResolvedValueOnce(Response.json({ id: "thread", messages: [original] }))
      .mockResolvedValueOnce(Response.json({ id: "reply", threadId: "thread" }));
    const response = await sendEmail(args);
    expect(response.data.threadId).toBe("thread");
    const calls = vi.mocked(fetch).mock.calls;
    expect(String(calls[0][0])).toContain("/messages/original?");
    expect(String(calls[1][0])).toContain("/threads/thread?");
    expect(calls[1][1]?.cache).toBe("no-store");
    const payload = JSON.parse(String(calls[2][1]?.body));
    expect(payload.threadId).toBe("thread");
    const mime = Buffer.from(payload.raw, "base64url").toString("utf8");
    expect(mime).toContain("Subject: Meeting next week");
    expect(mime).toContain("In-Reply-To: <original@example.com>");
    expect(mime).toContain("References: <original@example.com>");
    expect(mime).toContain("To: person@example.com");
    expect(args.onSubmissionStart).toHaveBeenCalledOnce();
  });

  it.each([
    ["reply", [original, { id: "archived" }]],
    ["delivery notification", [original, { id: "mailer-daemon" }]],
    ["missing message", []],
    ["different sender or recipient", [{ ...original, payload: { headers: original.payload.headers.slice(1) } }]],
    ["unverified RFC parent", [{ ...original, payload: { headers: original.payload.headers.slice(0, 2) } }]],
    ["wrong original", [{ ...original, id: "other" }]],
    ["trash", [{ ...original, labelIds: ["SENT", "TRASH"] }]]
  ])("never posts when thread has %s", async (_, messages) => {
    vi.mocked(fetch).mockResolvedValueOnce(Response.json({ id: "thread", messages }));
    await expect(sendEmail({ ...args, reply: { ...args.reply, threadId: "thread" } })).rejects.toThrow();
    expect(args.onSubmissionStart).not.toHaveBeenCalled();
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("does not fall back to a new message when mailbox reads fail", async () => {
    vi.mocked(fetch).mockResolvedValueOnce(new Response(null, { status: 403 }));
    await expect(sendEmail(args)).rejects.toThrow();
    expect(args.onSubmissionStart).not.toHaveBeenCalled();
    expect(fetch).toHaveBeenCalledOnce();
  });
});
