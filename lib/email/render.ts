/**
 * Minimal, email-client-safe HTML layout (tables + inline styles).
 * Branding: platform default (DAIta Spark) or an association's colors/name.
 */
export type EmailBranding = {
  brandName?: string;
  primaryColor?: string;
  logoUrl?: string | null;
};

export type EmailContent = {
  preheader?: string;
  heading: string;
  paragraphs: string[];
  button?: { label: string; url: string };
  footnote?: string;
  branding?: EmailBranding;
};

export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const SAFE_COLOR = /^#[0-9a-fA-F]{3,8}$/;

export function renderEmail(c: EmailContent): { html: string; text: string } {
  const color = c.branding?.primaryColor && SAFE_COLOR.test(c.branding.primaryColor)
    ? c.branding.primaryColor
    : "#7932dc";
  const brand = escapeHtml(c.branding?.brandName ?? "DAIta Spark");
  const logo = c.branding?.logoUrl
    ? `<img src="${escapeHtml(c.branding.logoUrl)}" alt="${brand}" height="40" style="height:40px;display:block;border:0">`
    : `<span style="font:800 18px Arial,sans-serif;color:#152347">${brand}</span>`;

  const paragraphs = c.paragraphs
    .map((p) => `<p style="margin:0 0 16px;font:16px/1.6 Arial,sans-serif;color:#152347">${escapeHtml(p)}</p>`)
    .join("");
  const button = c.button
    ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 24px"><tr><td style="border-radius:10px;background:${color}">
         <a href="${escapeHtml(c.button.url)}" style="display:inline-block;padding:13px 22px;font:700 16px Arial,sans-serif;color:#ffffff;text-decoration:none;border-radius:10px">${escapeHtml(c.button.label)}</a>
       </td></tr></table>
       <p style="margin:0 0 16px;font:12px/1.5 Arial,sans-serif;color:#5b6480">If the button doesn't work, copy this link into your browser:<br><a href="${escapeHtml(c.button.url)}" style="color:${color};word-break:break-all">${escapeHtml(c.button.url)}</a></p>`
    : "";
  const footnote = c.footnote
    ? `<p style="margin:16px 0 0;font:12px/1.5 Arial,sans-serif;color:#5b6480">${escapeHtml(c.footnote)}</p>`
    : "";

  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head>
<body style="margin:0;padding:0;background:#f5f2fb">
<span style="display:none!important;opacity:0;color:transparent;height:0;width:0;overflow:hidden">${escapeHtml(c.preheader ?? "")}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f5f2fb;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:16px;border:1px solid #e9e7f2">
<tr><td style="padding:24px 28px 8px">${logo}</td></tr>
<tr><td style="padding:8px 28px 28px">
<h1 style="margin:0 0 16px;font:800 22px/1.3 Arial,sans-serif;color:#152347">${escapeHtml(c.heading)}</h1>
${paragraphs}${button}${footnote}
</td></tr></table>
<p style="margin:16px 0 0;font:11px Arial,sans-serif;color:#8a90a8">Sent by DAIta Spark · AI Leadership Assessment</p>
</td></tr></table></body></html>`;

  const text = [
    c.heading,
    "",
    ...c.paragraphs.flatMap((p) => [p, ""]),
    ...(c.button ? [`${c.button.label}: ${c.button.url}`, ""] : []),
    ...(c.footnote ? [c.footnote, ""] : []),
    "— DAIta Spark · AI Leadership Assessment",
  ].join("\n");

  return { html, text };
}
