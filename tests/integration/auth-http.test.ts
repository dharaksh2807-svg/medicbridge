import "dotenv/config";
import { describe, expect, it } from "vitest";
import { roleSchema } from "@/contracts/auth";

// Explicit opt-in to a running local application. Uses existing synthetic accounts,
// creates only sessions, and never edits users, memberships or operational data.
const baseUrl = process.env.TEST_AUTH_BASE_URL;
const password = process.env.DEMO_SEED_PASSWORD;
if (
  baseUrl &&
  !["localhost", "127.0.0.1"].includes(new URL(baseUrl).hostname)
) {
  throw new Error("Authentication regression requires a local application.");
}
function client() {
  const cookies = new Map<string, string>();
  return async (path: string, body?: Record<string, string>) => {
    const response = await fetch(new URL(path, baseUrl), {
      method: body ? "POST" : "GET",
      headers: {
        Cookie: [...cookies]
          .map(([key, value]) => `${key}=${value}`)
          .join("; "),
        ...(body
          ? { "Content-Type": "application/x-www-form-urlencoded" }
          : {}),
      },
      body: body ? new URLSearchParams(body) : undefined,
      redirect: "manual",
    });
    for (const cookie of response.headers.getSetCookie()) {
      const pair = cookie.split(";", 1)[0];
      const separator = pair.indexOf("=");
      const key = pair.slice(0, separator);
      const value = pair.slice(separator + 1);
      if (value) cookies.set(key, value);
      else cookies.delete(key);
    }
    return response;
  };
}
describe.skipIf(!baseUrl)("production Auth.js HTTP regression", () => {
  it("serves favicon and protects unauthenticated routes", async () => {
    const request = client();
    const icon = await request("/favicon.ico");
    expect(icon.status).toBe(200);
    expect(icon.headers.get("content-type")).toContain("image/");
    expect((await icon.arrayBuffer()).byteLength).toBeGreaterThan(22);
    const dashboard = await request("/dashboard");
    expect(dashboard.status).toBe(307);
    expect(dashboard.headers.get("location")).toContain("/login");
    expect((await request("/api/v1/facilities?q=DEMO-&pageSize=25")).status).toBe(401);
  });
  for (const role of roleSchema.options) {
    it(`${role} authenticates, displays scope, enforces RBAC and signs out`, async () => {
      expect(password, "DEMO_SEED_PASSWORD must be configured").toBeTruthy();
      const request = client();
      const { csrfToken } = await (await request("/api/auth/csrf")).json();
      const credentials = {
        email: `${role.toLowerCase()}@demo.medibridge.invalid`,
        password: password!,
        csrfToken,
        callbackUrl: `${baseUrl}/dashboard`,
        json: "true",
      };
      const rejected = await request("/api/auth/callback/credentials", {
        ...credentials,
        password: "invalid-synthetic-password",
      });
      expect((await rejected.json()).url).toContain("CredentialsSignin");
      expect(
        (await (await request("/api/auth/session")).json()).user,
      ).toBeUndefined();
      const login = await request(
        "/api/auth/callback/credentials",
        credentials,
      );
      expect((await login.json()).url).not.toContain("error=");
      const session = await (await request("/api/auth/session")).json();
      expect(session.user.email).toBe(credentials.email);
      expect(session.user.id).toBeTruthy();
      const dashboard = await request("/dashboard");
      expect(dashboard.status).toBe(200);
      const html = await dashboard.text();
      expect(html).toContain(role);
      expect(html).toContain("Authorised facility scope");
      const directory = await request("/api/v1/facilities?q=DEMO-&pageSize=25");
      expect(directory.status).toBe(200);
      const { data: facilities } = await directory.json();
      expect(facilities.length).toBeGreaterThanOrEqual(3);
      const assignedCode = [
        "FACILITY_MANAGER",
        "LOGISTICS_COORDINATOR",
      ].includes(role)
        ? "DEMO-B"
        : "DEMO-A";
      if (role === "PLATFORM_ADMIN") {
        expect(html).toContain("All facilities (platform-wide access)");
      } else {
        expect(html).toContain(assignedCode);
        expect(html).toContain(
          facilities.find((f: { code: string }) => f.code === assignedCode)
            .name,
        );
      }
      for (const facility of facilities) {
        const ledger = await request(
          `/api/v1/facilities/${facility.id}/ledger`,
        );
        expect(ledger.status).toBe(
          role === "PLATFORM_ADMIN" || facility.code === assignedCode
            ? 200
            : 403,
        );
      }
      const signoutCsrf = await (await request("/api/auth/csrf")).json();
      expect(
        (
          await request("/api/auth/signout", {
            csrfToken: signoutCsrf.csrfToken,
            json: "true",
          })
        ).status,
      ).toBe(200);
      expect(
        (await (await request("/api/auth/session")).json()).user,
      ).toBeUndefined();
      expect((await request("/api/v1/facilities")).status).toBe(401);
    }, role === "PLATFORM_ADMIN" ? 60000 : 30000);
  }
});
