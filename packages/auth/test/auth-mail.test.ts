import { describe, expect, it } from "vite-plus/test";

import {
  mailLanguageFromHeaders,
  passwordResetMail,
  verificationMail,
  workspaceInvitationMail,
} from "../src/auth-mail";

const LINK = 'https://auth.example.test/t?a=1&b="<x>"';
const ESCAPED = "https://auth.example.test/t?a=1&amp;b=&quot;&lt;x&gt;&quot;";

describe("transactional mail", () => {
  it("escapes links and states the same one-hour reset expiry in both parts", () => {
    const message = passwordResetMail(LINK, "alpha@example.test");
    expect(message.to).toBe("alpha@example.test");
    expect(message.subject).toBe("Reset your Meltiply password");
    expect(message.html).toContain(`href="${ESCAPED}"`);
    expect(message.html).toContain("expires in 1 hour");
    expect(message.text).toContain("expires in 1 hour");
    expect(message.html).toContain("did not request a password reset");
    expect(message.text).toContain("did not request a password reset");
    expect(message.html).toContain("<strong>Meltiply</strong>");
    expect(message.text.startsWith("Meltiply\n\n")).toBe(true);
  });

  it("states verification expiry and ignore guidance in both parts", () => {
    const message = verificationMail(LINK, "alpha@example.test");
    for (const part of [message.html, message.text]) {
      expect(part).toContain("expires in 1 hour");
      expect(part).toContain("did not create a Meltiply account");
    }
    expect(message.subject).not.toContain("token");
  });

  it.each([
    ["de" as const, "Bestätigen Sie Ihre Meltiply-E-Mail-Adresse", "1 Stunde ab"],
    ["es" as const, "Verifica tu correo electrónico de Meltiply", "caduca en 1 hora"],
  ])("renders verification mail in %s", (language, subject, expiry) => {
    const message = verificationMail(LINK, "alpha@example.test", language);
    expect(message.subject).toBe(subject);
    expect(message.html).toContain(expiry);
    expect(message.text).toContain(expiry);
  });

  it("keeps the seven-day invitation expiry and escapes the workspace in HTML", () => {
    const message = workspaceInvitationMail(
      LINK,
      "alpha@example.test",
      "A <quoted> workspace",
      "es",
    );
    expect(message.html).toContain("A &lt;quoted&gt; workspace");
    expect(message.text).toContain("A <quoted> workspace");
    expect(message.html).toContain("caduca en 7 días");
    expect(message.text).toContain("caduca en 7 días");
    expect(message.subject).toBe("Te invitaron a A <quoted> workspace en Meltiply");
    const controlled = workspaceInvitationMail(LINK, "alpha@example.test", "A\nB\u0007", "es");
    expect(controlled.subject).toBe("Te invitaron a A B en Meltiply");
    expect(controlled.text).toContain("A\nB\u0007");
  });

  it("substitutes invitation workspace names literally in one pass", () => {
    for (const workspaceName of ["Cash$$ Club", "A$`B", "{link}"]) {
      const message = workspaceInvitationMail(LINK, "alpha@example.test", workspaceName);
      expect(message.subject).toBe(`You're invited to ${workspaceName} on Meltiply`);
      expect(message.text).toContain(`join the ${workspaceName} workspace on Meltiply`);
      expect(message.html).toContain(`<strong>${workspaceName}</strong>`);
    }

    const namedAfterPlaceholder = workspaceInvitationMail(LINK, "alpha@example.test", "{link}");
    expect(namedAfterPlaceholder.text.split(LINK)).toHaveLength(2);
  });

  it("uses the explicit UI language before accept-language and falls back safely", () => {
    expect(
      mailLanguageFromHeaders(
        new Headers({ "accept-language": "fr-FR,fr;q=0.8", "x-meltiply-language": "de" }),
      ),
    ).toBe("de");
    expect(mailLanguageFromHeaders(new Headers({ "accept-language": "es-MX,es;q=0.8" }))).toBe(
      "es",
    );
    expect(mailLanguageFromHeaders(new Headers({ "accept-language": "xx" }))).toBe("en");
  });
});
