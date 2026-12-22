# AnO Parts Ordering

The crew fills out a materials form on their iPads. Every Monday at 6 AM Central the office gets one Excel file of
what to order, with the quantities added up.

- **Crew form** (`/`): no sign-in. Start typing a part or part number and pick it from the list (`public/match.js`), set the quantity, and a line for anything not on the list. Works with no signal and sends later.
- **Office page** (`/office`): needs the office PIN. This week's list, past lists, the parts list and settings.
- Anyone who has the form's link can send a request. Remove a wrong one on the office page.

## Setup

1. Cloudflare: create a Worker from this repository. Build command `npm ci`, deploy command `npx wrangler deploy`. The Worker name must stay `ano-partsordering`.
2. **Right away**, open `/office` and set the email address and PIN. Whoever opens it first sets the PIN.
3. Email: in Cloudflare, turn on Email Sending for a domain the company owns, then set `FROM_EMAIL` in `wrangler.jsonc`
   to an address on that domain and push. Check it with Settings → Send a test email. Until then, download the file from Past lists.
4. Correct the parts list on the office page. The starter list in `src/parts.js` is a draft.
5. On each iPad: open the link in Safari, Share → Add to Home Screen, then open it once with signal.

Forgot the PIN? Add a secret named `RESET_PIN` (6 to 10 digits) to the Worker, sign in with it, set a new PIN in Settings, then delete the secret.

## Work on it

`npm ci`, `npm run dev`, `npm test`. The Monday job runs hourly from 6 AM Central until the email goes out, and never sends the same week twice.
