// Sends the customer an automatic "we got your request" email when the
// grooming request form is submitted. Netlify runs this on every verified
// (non-spam) form submission. Email goes out through the business mailbox
// using the SMTP settings in Netlify's environment variables:
//   SMTP_USER  the sending mailbox, e.g. a Gmail address for the business
//   SMTP_PASS  an app password for that mailbox (never a normal password)
//   SMTP_HOST  optional, defaults to smtp.gmail.com (Microsoft 365: smtp.office365.com)
//   SMTP_PORT  optional, 465 (Gmail) or 587 (Microsoft 365)
//   REPLY_TO   optional, where customer replies go (e.g. RochesterHills@woofies.com)
import nodemailer from 'nodemailer';

const BUSINESS = "Woofie's of Rochester Hills";
const PHONE = '(248) 600-5136';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function buildEmail(d) {
  const first = String(d.name || '').trim().split(/\s+/)[0] || 'there';
  const method = String(d['contact-preference'] || 'text').toLowerCase();
  const pets = String(d.pets || '').split('\n').filter(Boolean);
  const times = String(d['preferred-times'] || '').replace(/ ⭐/g, '').split('\n').filter(Boolean);
  const total = d['estimated-starting-total'] || '';
  const freq = d['grooming-frequency'] || '';

  const text = [
    `Hi ${first},`,
    '',
    `Thanks for your grooming request! 🐾 Here's a copy for your records. We can't wait to pamper your pup.`,
    '',
    `Please note: this is a request, not a confirmed appointment yet. We'll review your preferred times and confirm by ${method}, usually within one business day. Once we lock in a time, you'll get a booking confirmation by text or email.`,
    '',
    'Here\'s what you sent us:',
    '',
    'Pet(s):', ...pets.map((p) => `  • ${p}`),
    '',
    'Preferred times:', ...times.map((t) => `  • ${t.replace(/^\d+\.\s*/, '')}`),
    ...(total ? ['', `Estimated starting total: ${total}`, '(Starting prices. Your groomer confirms the final price based on size, coat and temperament.)'] : []),
    ...(freq ? ['', `How often: ${freq}`] : []),
    '',
    `Need to change something? Just reply to this email or call or text us at ${PHONE}.`,
    '',
    'Wags and wiggles,',
    BUSINESS,
  ].join('\n');

  const li = (arr) => arr.map((x) => `<li>${esc(x)}</li>`).join('');
  const html = `<div style="font-family:Arial,sans-serif;color:#404040;max-width:560px;line-height:1.5">
<div style="background:#021D49;color:#fff;padding:18px 22px;border-radius:12px 12px 0 0"><b style="font-size:18px">${esc(BUSINESS)}</b></div>
<div style="border:1px solid #dbe7ef;border-top:0;padding:22px;border-radius:0 0 12px 12px">
<p>Hi ${esc(first)},</p>
<p>Thanks for your grooming request! 🐾 Here's a copy for your records. We can't wait to pamper your pup.</p>
<p style="background:#fff8e1;border:2px solid #f2b705;border-radius:10px;padding:12px 14px"><b>This is a request, not a confirmed appointment yet.</b> We'll review your preferred times and confirm by ${esc(method)}, usually within one business day. Once we lock in a time, you'll get a booking confirmation by text or email.</p>
<p style="margin-bottom:4px"><b style="color:#021D49">Pet(s)</b></p><ul style="margin-top:0">${li(pets)}</ul>
<p style="margin-bottom:4px"><b style="color:#021D49">Preferred times</b></p><ul style="margin-top:0">${li(times.map((t) => t.replace(/^\d+\.\s*/, '')))}</ul>
${total ? `<p><b style="color:#021D49">Estimated starting total:</b> <b style="color:#00788a">${esc(total)}</b><br><span style="font-size:13px">Starting prices. Your groomer confirms the final price based on size, coat and temperament.</span></p>` : ''}
${freq ? `<p><b style="color:#021D49">How often:</b> ${esc(freq)}</p>` : ''}
<p>Need to change something? Just reply to this email or call or text us at <a href="tel:+12486005136" style="color:#00788a">${PHONE}</a>.</p>
<p>Wags and wiggles,<br>${esc(BUSINESS)}</p></div></div>`;

  return { subject: "We got your grooming request! 🐾", text, html };
}

export default async (req) => {
  let payload;
  try { ({ payload } = await req.json()); } catch { return new Response('bad request', { status: 400 }); }
  const d = payload?.data || {};
  if (payload?.form_name !== 'grooming-request' || d['bot-field']) return new Response('skipped');
  if (d['email-copy'] !== 'Yes') return new Response('customer did not ask for a copy');
  const to = String(d.email || '').trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) return new Response('no valid email');

  const user = process.env.SMTP_USER, pass = process.env.SMTP_PASS;
  if (!user || !pass) { console.log('SMTP_USER/SMTP_PASS not set; receipt email skipped'); return new Response('email not configured'); }

  const port = Number(process.env.SMTP_PORT || (/office365|outlook/i.test(process.env.SMTP_HOST || '') ? 587 : 465));
  const transport = nodemailer.createTransport({ host: process.env.SMTP_HOST || 'smtp.gmail.com', port, secure: port === 465, requireTLS: port !== 465, auth: { user, pass } });
  const { subject, text, html } = buildEmail(d);
  await transport.sendMail({ from: `"${BUSINESS}" <${user}>`, to, replyTo: process.env.REPLY_TO || user, subject, text, html });
  return new Response('sent');
};
