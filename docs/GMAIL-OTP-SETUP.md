# Send FlowForge OTP from a Gmail account

FlowForge can send account-verification and password-reset email through Gmail SMTP. This only configures the sender; recipients can be regular Gmail or other email addresses.

## 1. Create a Google App Password

1. Sign in to the Gmail/Google Account you want FlowForge to send from.
2. Turn on **2-Step Verification**.
3. Open [Google App Passwords](https://myaccount.google.com/apppasswords) and create an App Password for FlowForge.
4. Copy the generated password. Google may display it in groups; FlowForge ignores spaces.

Use the App Password, **not** the Gmail account's normal password. Google requires 2-Step Verification for App Passwords. Some work/school accounts and accounts using Advanced Protection may not offer the App Password option; see [Google's instructions](https://support.google.com/accounts/answer/185833?hl=en).

## 2. Set local backend environment

From the repository root, create the private environment file once:

```powershell
Copy-Item backend\.env.example backend\.env
notepad backend\.env
```

Set these values in `backend/.env`:

```env
EMAIL_PROVIDER=gmail
GMAIL_USER=your-address@gmail.com
GMAIL_APP_PASSWORD=your-google-app-password
EMAIL_FROM="FlowForge <your-address@gmail.com>"
DEV_AUTO_VERIFY=false
```

Replace both address placeholders with the same Gmail address. `EMAIL_FROM` can use a Gmail-approved send-as alias, but using the authenticated address is simplest. Do not send `backend/.env` to anyone or commit it to GitHub. The App Password is a secret; never put it in frontend code, screenshots, a ZIP, or chat.

Make sure `MONGO_URI` is also set to a running local MongoDB or MongoDB Atlas database. OTP verification and user records are stored in that database.

## 3. Restart and test email delivery

Stop the existing dev process with `Ctrl+C`, then start from the repository root:

```powershell
npm run dev
```

You can send a non-OTP test message to your own inbox:

```powershell
npm run email:test --workspace backend -- your-address@gmail.com
```

Then create a company workspace from the signup page using an email address that is not already registered. Check Inbox and Spam for the verification code. The backend terminal should report `sent via Gmail SMTP` if Gmail accepted the message.

## Troubleshooting

- `GMAIL_USER or GMAIL_APP_PASSWORD is missing`: check `backend/.env` and restart the server.
- `Invalid login` / authentication error: use an App Password, not the regular Google password; ensure 2-Step Verification is enabled.
- Gmail account has no App Password option: managed/Advanced Protection accounts can restrict it. Use Resend with a verified domain instead, or choose another transactional email provider.
- Email accepted but not visible: check Spam, confirm the recipient address, and inspect the email test/backend logs.
- OTP is skipped: set `DEV_AUTO_VERIFY=false` and restart.

Gmail SMTP is best for low-volume personal testing. A public production app should use a transactional email provider with a verified domain, sender authentication, and appropriate abuse controls. Gmail sending quotas and account policies apply.
