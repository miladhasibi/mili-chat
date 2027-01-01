import { createTransport } from "nodemailer";
import { config } from "./config.ts";

export const mailEnabled = Boolean(config.SMTP_HOST && config.SMTP_FROM);

export async function sendInvitation(email: string, link: string) {
  const transport = createTransport({
    host: config.SMTP_HOST,
    port: config.SMTP_PORT,
    secure: config.SMTP_PORT === 465,
    requireTLS: true,
    auth: config.SMTP_USER ? { user: config.SMTP_USER, pass: config.SMTP_PASSWORD } : undefined,
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
  });
  await transport.sendMail({
    from: config.SMTP_FROM,
    to: email,
    subject: "دعوت به میلی چت",
    text: `برای ساخت حساب با همین ایمیل، تا ۲۴ ساعت آینده از این لینک یک‌بارمصرف استفاده کنید.\n\n${link}\n\nاگر منتظر این دعوت نبودید، این ایمیل را نادیده بگیرید.`,
  });
}
