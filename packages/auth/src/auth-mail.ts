import { escapeMailHtml } from "@meltiply/domain/mail-content";

export const authMailLinkExpirySeconds = 3600;

const mailLanguages = ["en", "es", "pt-BR", "fr", "de", "it", "zh", "vi"] as const;
export type MailLanguage = (typeof mailLanguages)[number];

type MailKindCopy = {
  readonly html: string;
  readonly subject: string;
  readonly text: string;
};

type MailCopy = {
  readonly footer: string;
  readonly invitation: MailKindCopy;
  readonly passwordReset: MailKindCopy;
  readonly verification: MailKindCopy;
};

const copies: Record<MailLanguage, MailCopy> = {
  en: {
    footer: "This automated message was sent by Meltiply.",
    invitation: {
      html: `<p>You have been invited to join the <strong>{workspace}</strong> workspace on Meltiply.</p><p><a href="{link}">Accept the invitation</a>. This link expires in 7 days.</p><p>If you were not expecting this invitation, ignore this email.</p>`,
      subject: "You're invited to {workspace} on Meltiply",
      text: "You have been invited to join the {workspace} workspace on Meltiply.\n\nAccept the invitation: {link}\nThis link expires in 7 days.\n\nIf you were not expecting this invitation, ignore this email.",
    },
    passwordReset: {
      html: `<p>Reset your Meltiply password by opening <a href="{link}">this link</a>. This link expires in 1 hour.</p><p>If you did not request a password reset, ignore this email.</p>`,
      subject: "Reset your Meltiply password",
      text: "Reset your Meltiply password by opening this link:\n\n{link}\n\nThis link expires in 1 hour.\n\nIf you did not request a password reset, ignore this email.",
    },
    verification: {
      html: `<p>Verify your Meltiply email address by opening <a href="{link}">this link</a>. This link expires in 1 hour.</p><p>If you did not create a Meltiply account, ignore this email.</p>`,
      subject: "Verify your Meltiply email",
      text: "Verify your Meltiply email address by opening this link:\n\n{link}\n\nThis link expires in 1 hour.\n\nIf you did not create a Meltiply account, ignore this email.",
    },
  },
  es: {
    footer: "Meltiply envió este mensaje automático.",
    invitation: {
      html: `<p>Te invitaron a unirte al espacio de trabajo <strong>{workspace}</strong> en Meltiply.</p><p><a href="{link}">Aceptar la invitación</a>. Este enlace caduca en 7 días.</p><p>Si no esperabas esta invitación, ignora este correo.</p>`,
      subject: "Te invitaron a {workspace} en Meltiply",
      text: "Te invitaron a unirte al espacio de trabajo {workspace} en Meltiply.\n\nAcepta la invitación: {link}\nEste enlace caduca en 7 días.\n\nSi no esperabas esta invitación, ignora este correo.",
    },
    passwordReset: {
      html: `<p>Restablece tu contraseña de Meltiply abriendo <a href="{link}">este enlace</a>. Este enlace caduca en 1 hora.</p><p>Si no solicitaste un restablecimiento de contraseña, ignora este correo.</p>`,
      subject: "Restablece tu contraseña de Meltiply",
      text: "Restablece tu contraseña de Meltiply abriendo este enlace:\n\n{link}\n\nEste enlace caduca en 1 hora.\n\nSi no solicitaste un restablecimiento de contraseña, ignora este correo.",
    },
    verification: {
      html: `<p>Verifica tu correo electrónico de Meltiply abriendo <a href="{link}">este enlace</a>. Este enlace caduca en 1 hora.</p><p>Si no creaste una cuenta de Meltiply, ignora este correo.</p>`,
      subject: "Verifica tu correo electrónico de Meltiply",
      text: "Verifica tu correo electrónico de Meltiply abriendo este enlace:\n\n{link}\n\nEste enlace caduca en 1 hora.\n\nSi no creaste una cuenta de Meltiply, ignora este correo.",
    },
  },
  "pt-BR": {
    footer: "Esta mensagem automática foi enviada pela Meltiply.",
    invitation: {
      html: `<p>Você foi convidado para participar do espaço de trabalho <strong>{workspace}</strong> na Meltiply.</p><p><a href="{link}">Aceitar o convite</a>. Este link expira em 7 dias.</p><p>Se você não esperava este convite, ignore este e-mail.</p>`,
      subject: "Você foi convidado para {workspace} na Meltiply",
      text: "Você foi convidado para participar do espaço de trabalho {workspace} na Meltiply.\n\nAceite o convite: {link}\nEste link expira em 7 dias.\n\nSe você não esperava este convite, ignore este e-mail.",
    },
    passwordReset: {
      html: `<p>Redefina sua senha da Meltiply abrindo <a href="{link}">este link</a>. Este link expira em 1 hora.</p><p>Se você não solicitou a redefinição de senha, ignore este e-mail.</p>`,
      subject: "Redefina sua senha da Meltiply",
      text: "Redefina sua senha da Meltiply abrindo este link:\n\n{link}\n\nEste link expira em 1 hora.\n\nSe você não solicitou a redefinição de senha, ignore este e-mail.",
    },
    verification: {
      html: `<p>Verifique seu e-mail da Meltiply abrindo <a href="{link}">este link</a>. Este link expira em 1 hora.</p><p>Se você não criou uma conta da Meltiply, ignore este e-mail.</p>`,
      subject: "Verifique seu e-mail da Meltiply",
      text: "Verifique seu e-mail da Meltiply abrindo este link:\n\n{link}\n\nEste link expira em 1 hora.\n\nSe você não criou uma conta da Meltiply, ignore este e-mail.",
    },
  },
  fr: {
    footer: "Ce message automatique a été envoyé par Meltiply.",
    invitation: {
      html: `<p>Vous avez été invité à rejoindre l’espace de travail <strong>{workspace}</strong> sur Meltiply.</p><p><a href="{link}">Accepter l’invitation</a>. Ce lien expire dans 7 jours.</p><p>Si vous n’attendiez pas cette invitation, ignorez cet e-mail.</p>`,
      subject: "Vous êtes invité à rejoindre {workspace} sur Meltiply",
      text: "Vous avez été invité à rejoindre l’espace de travail {workspace} sur Meltiply.\n\nAcceptez l’invitation : {link}\nCe lien expire dans 7 jours.\n\nSi vous n’attendiez pas cette invitation, ignorez cet e-mail.",
    },
    passwordReset: {
      html: `<p>Réinitialisez votre mot de passe Meltiply en ouvrant <a href="{link}">ce lien</a>. Ce lien expire dans 1 heure.</p><p>Si vous n’avez pas demandé de réinitialisation, ignorez cet e-mail.</p>`,
      subject: "Réinitialisez votre mot de passe Meltiply",
      text: "Réinitialisez votre mot de passe Meltiply en ouvrant ce lien :\n\n{link}\n\nCe lien expire dans 1 heure.\n\nSi vous n’avez pas demandé de réinitialisation, ignorez cet e-mail.",
    },
    verification: {
      html: `<p>Vérifiez votre adresse e-mail Meltiply en ouvrant <a href="{link}">ce lien</a>. Ce lien expire dans 1 heure.</p><p>Si vous n’avez pas créé de compte Meltiply, ignorez cet e-mail.</p>`,
      subject: "Vérifiez votre adresse e-mail Meltiply",
      text: "Vérifiez votre adresse e-mail Meltiply en ouvrant ce lien :\n\n{link}\n\nCe lien expire dans 1 heure.\n\nSi vous n’avez pas créé de compte Meltiply, ignorez cet e-mail.",
    },
  },
  de: {
    footer: "Diese automatische Nachricht wurde von Meltiply gesendet.",
    invitation: {
      html: `<p>Sie wurden eingeladen, dem Arbeitsbereich <strong>{workspace}</strong> auf Meltiply beizutreten.</p><p><a href="{link}">Einladung annehmen</a>. Dieser Link läuft in 7 Tagen ab.</p><p>Wenn Sie diese Einladung nicht erwartet haben, ignorieren Sie diese E-Mail.</p>`,
      subject: "Sie wurden zu {workspace} auf Meltiply eingeladen",
      text: "Sie wurden eingeladen, dem Arbeitsbereich {workspace} auf Meltiply beizutreten.\n\nEinladung annehmen: {link}\nDieser Link läuft in 7 Tagen ab.\n\nWenn Sie diese Einladung nicht erwartet haben, ignorieren Sie diese E-Mail.",
    },
    passwordReset: {
      html: `<p>Setzen Sie Ihr Meltiply-Passwort über <a href="{link}">diesen Link</a> zurück. Dieser Link läuft in 1 Stunde ab.</p><p>Wenn Sie kein Zurücksetzen angefordert haben, ignorieren Sie diese E-Mail.</p>`,
      subject: "Setzen Sie Ihr Meltiply-Passwort zurück",
      text: "Setzen Sie Ihr Meltiply-Passwort über diesen Link zurück:\n\n{link}\n\nDieser Link läuft in 1 Stunde ab.\n\nWenn Sie kein Zurücksetzen angefordert haben, ignorieren Sie diese E-Mail.",
    },
    verification: {
      html: `<p>Bestätigen Sie Ihre Meltiply-E-Mail-Adresse über <a href="{link}">diesen Link</a>. Dieser Link läuft in 1 Stunde ab.</p><p>Wenn Sie kein Meltiply-Konto erstellt haben, ignorieren Sie diese E-Mail.</p>`,
      subject: "Bestätigen Sie Ihre Meltiply-E-Mail-Adresse",
      text: "Bestätigen Sie Ihre Meltiply-E-Mail-Adresse über diesen Link:\n\n{link}\n\nDieser Link läuft in 1 Stunde ab.\n\nWenn Sie kein Meltiply-Konto erstellt haben, ignorieren Sie diese E-Mail.",
    },
  },
  it: {
    footer: "Questo messaggio automatico è stato inviato da Meltiply.",
    invitation: {
      html: `<p>Sei stato invitato a entrare nello spazio di lavoro <strong>{workspace}</strong> su Meltiply.</p><p><a href="{link}">Accetta l’invito</a>. Questo link scade tra 7 giorni.</p><p>Se non attendevi questo invito, ignora questa email.</p>`,
      subject: "Sei stato invitato a {workspace} su Meltiply",
      text: "Sei stato invitato a entrare nello spazio di lavoro {workspace} su Meltiply.\n\nAccetta l’invito: {link}\nQuesto link scade tra 7 giorni.\n\nSe non attendevi questo invito, ignora questa email.",
    },
    passwordReset: {
      html: `<p>Reimposta la tua password Meltiply aprendo <a href="{link}">questo link</a>. Questo link scade tra 1 ora.</p><p>Se non hai richiesto la reimpostazione, ignora questa email.</p>`,
      subject: "Reimposta la tua password Meltiply",
      text: "Reimposta la tua password Meltiply aprendo questo link:\n\n{link}\n\nQuesto link scade tra 1 ora.\n\nSe non hai richiesto la reimpostazione, ignora questa email.",
    },
    verification: {
      html: `<p>Verifica il tuo indirizzo email Meltiply aprendo <a href="{link}">questo link</a>. Questo link scade tra 1 ora.</p><p>Se non hai creato un account Meltiply, ignora questa email.</p>`,
      subject: "Verifica il tuo indirizzo email Meltiply",
      text: "Verifica il tuo indirizzo email Meltiply aprendo questo link:\n\n{link}\n\nQuesto link scade tra 1 ora.\n\nSe non hai creato un account Meltiply, ignora questa email.",
    },
  },
  zh: {
    footer: "此自动邮件由 Meltiply 发送。",
    invitation: {
      html: `<p>你受邀加入 Meltiply 上的 <strong>{workspace}</strong> 工作区。</p><p><a href="{link}">接受邀请</a>。此链接将在 7 天后过期。</p><p>如果你没有预期收到此邀请，请忽略此邮件。</p>`,
      subject: "你受邀加入 Meltiply 上的 {workspace}",
      text: "你受邀加入 Meltiply 上的 {workspace} 工作区。\n\n接受邀请：{link}\n此链接将在 7 天后过期。\n\n如果你没有预期收到此邀请，请忽略此邮件。",
    },
    passwordReset: {
      html: `<p>打开<a href="{link}">此链接</a>重置你的 Meltiply 密码。此链接将在 1 小时后过期。</p><p>如果你没有请求重置密码，请忽略此邮件。</p>`,
      subject: "重置你的 Meltiply 密码",
      text: "打开此链接重置你的 Meltiply 密码：\n\n{link}\n\n此链接将在 1 小时后过期。\n\n如果你没有请求重置密码，请忽略此邮件。",
    },
    verification: {
      html: `<p>打开<a href="{link}">此链接</a>验证你的 Meltiply 邮箱地址。此链接将在 1 小时后过期。</p><p>如果你没有创建 Meltiply 账户，请忽略此邮件。</p>`,
      subject: "验证你的 Meltiply 邮箱",
      text: "打开此链接验证你的 Meltiply 邮箱地址：\n\n{link}\n\n此链接将在 1 小时后过期。\n\n如果你没有创建 Meltiply 账户，请忽略此邮件。",
    },
  },
  vi: {
    footer: "Thông báo tự động này do Meltiply gửi.",
    invitation: {
      html: `<p>Bạn được mời tham gia không gian làm việc <strong>{workspace}</strong> trên Meltiply.</p><p><a href="{link}">Chấp nhận lời mời</a>. Liên kết này hết hạn sau 7 ngày.</p><p>Nếu bạn không mong đợi lời mời này, hãy bỏ qua email này.</p>`,
      subject: "Bạn được mời tham gia {workspace} trên Meltiply",
      text: "Bạn được mời tham gia không gian làm việc {workspace} trên Meltiply.\n\nChấp nhận lời mời: {link}\nLiên kết này hết hạn sau 7 ngày.\n\nNếu bạn không mong đợi lời mời này, hãy bỏ qua email này.",
    },
    passwordReset: {
      html: `<p>Đặt lại mật khẩu Meltiply bằng cách mở <a href="{link}">liên kết này</a>. Liên kết này hết hạn sau 1 giờ.</p><p>Nếu bạn không yêu cầu đặt lại mật khẩu, hãy bỏ qua email này.</p>`,
      subject: "Đặt lại mật khẩu Meltiply",
      text: "Đặt lại mật khẩu Meltiply bằng cách mở liên kết này:\n\n{link}\n\nLiên kết này hết hạn sau 1 giờ.\n\nNếu bạn không yêu cầu đặt lại mật khẩu, hãy bỏ qua email này.",
    },
    verification: {
      html: `<p>Xác minh địa chỉ email Meltiply bằng cách mở <a href="{link}">liên kết này</a>. Liên kết này hết hạn sau 1 giờ.</p><p>Nếu bạn không tạo tài khoản Meltiply, hãy bỏ qua email này.</p>`,
      subject: "Xác minh email Meltiply của bạn",
      text: "Xác minh địa chỉ email Meltiply bằng cách mở liên kết này:\n\n{link}\n\nLiên kết này hết hạn sau 1 giờ.\n\nNếu bạn không tạo tài khoản Meltiply, hãy bỏ qua email này.",
    },
  },
};

function isMailLanguage(value: string): value is MailLanguage {
  return (mailLanguages as readonly string[]).includes(value);
}

export function mailLanguageFromHeaders(headers?: Headers): MailLanguage {
  const explicit = headers?.get("x-meltiply-language")?.trim();
  if (explicit && isMailLanguage(explicit)) return explicit;
  for (const part of headers?.get("accept-language")?.split(",") ?? []) {
    const tag = part.split(";", 1)[0]?.trim();
    if (!tag) continue;
    if (isMailLanguage(tag)) return tag;
    const base = tag.toLowerCase().split("-", 1)[0];
    const matched = mailLanguages.find(
      (language) => language.toLowerCase().split("-", 1)[0] === base,
    );
    if (matched) return matched;
  }
  return "en";
}

const unsafeSubjectCharactersPattern = /[\p{Cc}\p{Cf}]+/gu;

function subjectValue(value: string): string {
  const sanitized = value.replace(unsafeSubjectCharactersPattern, " ").trim();
  return sanitized.length > 0 ? sanitized : "your team";
}

function render(
  copy: MailCopy,
  kind: "invitation" | "passwordReset" | "verification",
  values: {
    link: string;
    to: string;
    workspaceName?: string;
  },
) {
  const template = copy[kind];
  const workspace = values.workspaceName ?? "";
  const replacements = (value: string, workspaceValue: string, link: string) =>
    value.replace(/\{(link|workspace)\}/g, (_placeholder, name: string) =>
      name === "workspace" ? workspaceValue : link,
    );
  const htmlBody = replacements(
    template.html,
    escapeMailHtml(workspace),
    escapeMailHtml(values.link),
  );
  const textBody = replacements(template.text, workspace, values.link);
  return {
    html: `<div style="font-family:Arial,sans-serif;line-height:1.5;color:#17202a;max-width:560px"><p style="font-size:20px;margin:0 0 16px"><strong>Meltiply</strong></p>${htmlBody}<p style="color:#5f6b7a;font-size:12px;margin-top:24px">${copy.footer}</p></div>`,
    subject: replacements(template.subject, subjectValue(workspace), ""),
    text: `Meltiply\n\n${textBody}\n\n${copy.footer}`,
    to: values.to,
  };
}

export function passwordResetMail(link: string, to: string, language: MailLanguage = "en") {
  return render(copies[language], "passwordReset", { link, to });
}

export function verificationMail(link: string, to: string, language: MailLanguage = "en") {
  return render(copies[language], "verification", { link, to });
}

export function workspaceInvitationMail(
  link: string,
  to: string,
  workspaceName: string,
  language: MailLanguage = "en",
) {
  return render(copies[language], "invitation", { link, to, workspaceName });
}
