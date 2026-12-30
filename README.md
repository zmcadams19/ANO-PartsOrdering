# AnO Parts Ordering

The crew fills out a materials form on their iPads. Every Monday at 6 AM Central the office gets one Excel file of
what to order, with the quantities added up.

- **Crew form** (`/`): no sign-in. Start typing a part or part number and pick it from the list (`public/match.js`), set the quantity, and a line for anything not on the list. Works with no signal and sends later.
- **Office page** (`/office`): needs the office PIN. This week's list, past lists, the parts list and settings.
- Anyone who has the form's link can send a request. Remove a wrong one on the office page.

## Setup

1. Cloudflare: create a Worker from this repository. Build command `npm ci`, deploy command `npx wrangler deploy`. The Worker name must stay `ano-partsordering`.
2. **Right away**, open `/office` and set the email address and PIN. Whoever opens it first sets the PIN.
3. Email, in Cloudflare under Compute > Email Service:
   - Email Sending > Onboard Domain: enter the **subdomain** `parts.allnoneoutdoor.com`, not the main domain. For a main domain
     with no DMARC record Cloudflare adds a strict one (`p=reject`), which can get the company's other email rejected.
   - Email Routing > Destination Addresses: add each address that gets the Monday file and click the link in the email
     Cloudflare sends. The free plan only sends to verified addresses. Don't turn on Email Routing for the main domain; it changes where the company's email is delivered.
   - Office page > Settings > Send a test email. If an email fails, download the file from Past lists.
4. Parts: office page > Parts list > **Upload Excel file** (.xlsx, .xls or .csv; code in `public/import.js`). It guesses the columns and shows
   a preview before replacing the list. Parts not in the file are hidden. Until then the crew sees the draft list in `src/parts.js`.
5. On each iPad: open the link in Safari, Share → Add to Home Screen, then open it once with signal.

Claude list key: Settings > Make a new key. A scheduled Claude task sends it as the `x-list-key` header to read `/api/claude/list`
(the last Monday list and the current one), `/api/claude/latest.xlsx` and `/api/claude/current.xlsx`. It can't change anything.

Forgot the PIN? Add a secret named `RESET_PIN` (4 to 10 digits) to the Worker, sign in with it, set a new PIN in Settings, then delete the secret.

## Work on it

`npm ci`, `npm run dev`, `npm test`. The Monday job runs hourly from 6 AM Central until the email goes out, and never sends the same week twice.
