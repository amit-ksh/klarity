import "server-only";
import { SendEmailCommand, SESv2Client } from "@aws-sdk/client-sesv2";
import { SITE_URL } from "./site";

/** Email stays off until a sender verified in Amazon SES is configured. */
export const emailEnabled = () => Boolean(process.env.EMAIL_FROM);

let client: SESv2Client | undefined;

const escape = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export type EmailItem = { text: string; detail?: string; url: string };

/** Header values must stay on one line. */
const oneLine = (s: string) => s.replace(/[\r\n]+/g, " ").slice(0, 180);

export async function sendEmail(opts: { to: string; subject: string; intro?: string; items: EmailItem[]; unsubscribeToken: string }) {
  if (!emailEnabled()) return;
  client ??= new SESv2Client({});
  const page = `${SITE_URL}/unsubscribe?t=${opts.unsubscribeToken}`;
  const text = [
    ...(opts.intro ? [opts.intro, ""] : []),
    ...opts.items.flatMap((i) => [i.text, ...(i.detail ? [`  ${i.detail}`] : []), `  ${i.url}`, ""]),
    `Stop these emails: ${page}`,
  ].join("\n");
  const html = `<!doctype html><html><body style="font-family:Arial,sans-serif;color:#17161c;line-height:1.5;max-width:560px">
${opts.intro ? `<p>${escape(opts.intro)}</p>` : ""}
${opts.items
  .map(
    (i) =>
      `<p style="margin:0 0 20px"><strong>${escape(i.text)}</strong>${i.detail ? `<br><span style="color:#555">${escape(i.detail)}</span>` : ""}<br><a href="${escape(i.url)}">Open in Klarity</a></p>`,
  )
  .join("\n")}
<p style="color:#777;font-size:12px">You get this because of your notification settings in Klarity. <a href="${escape(page)}">Unsubscribe</a></p>
</body></html>`;
  await client.send(
    new SendEmailCommand({
      FromEmailAddress: process.env.EMAIL_FROM,
      Destination: { ToAddresses: [opts.to] },
      Content: {
        Simple: {
          Subject: { Data: oneLine(opts.subject) },
          Body: { Text: { Data: text }, Html: { Data: html } },
          Headers: [
            // Lets mail apps show their own unsubscribe button.
            { Name: "List-Unsubscribe", Value: `<${SITE_URL}/api/notifications/unsubscribe?t=${opts.unsubscribeToken}>` },
            { Name: "List-Unsubscribe-Post", Value: "List-Unsubscribe=One-Click" },
          ],
        },
      },
    }),
  );
}
