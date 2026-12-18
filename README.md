# Expense Manager (Android & iOS, phone + tablet)

Expense management app for **Home, Farm, Child and Other** expenses with three roles: **Admin**, **Supervisor**, **User**.
Built with **Expo (React Native)** and **Firebase** (Authentication + Firestore), so updates appear live on every device.

## Workflow

```
User creates request (category, vendor, amount)
        │
        ▼
Admin approves + assigns a Supervisor   ──or──  Admin rejects (with reason)
        │
        ▼
Supervisor: Start Processing → pays vendor → "Mark as Paid" (amount, mode, ref)
        │
        ▼
Admin: Settlements tab → selects paid expenses → records fund settlement to supervisor
        │
        ▼
Supervisor confirms the settlement was received
```

## Roles

| Role | Count | Can do |
|------|-------|--------|
| Admin | **Exactly one** (enforced by database rules) | Approve or reject supervisor and user accounts, onboard vendors, approve or reject requests and assign supervisors, settle funds with supervisors, dashboard |
| Supervisor | Many | Sign up, then wait for admin approval. Process assigned requests, record vendor payments, confirm settlements |
| User | Many | Sign up, then wait for admin approval. Create requests (choosing from vendors the admin onboarded), track status, cancel while pending |

Supervisors and users cannot use the app until the admin approves them. The waiting screen unlocks on its own once they are approved. The admin can also disable an account later.

## Setup (about 15 minutes)

### 1. Firebase
1. Go to https://console.firebase.google.com and create a project.
2. **Build → Authentication → Get started → Email/Password → Enable.**
3. **Build → Firestore Database → Create database** (production mode).
4. **Firestore → Rules:** paste the contents of `firestore.rules` and click **Publish**.
5. **Build → Storage → Get started** (for bill uploads). Then **Storage → Rules:** paste `storage.rules` and **Publish**.
   If Firebase asks to let Storage rules read Firestore, click **Allow**, because the rules check who owns each expense.
   Note: new projects need the Blaze (pay-as-you-go) plan to use Storage. The free usage allowance easily covers bill photos for a small team.
6. **Project settings → Your apps → Add app → Web (</>)**. Copy the `firebaseConfig` values, including `storageBucket`, into `src/firebase.js`.

### 2. Run the app
Requires Node.js 20+ on your computer.
```bash
npm install
npx expo install --fix     # aligns package versions with your Expo SDK
npx expo start
```
Install **Expo Go** on your Android or iOS phone or tablet and scan the QR code.

### 3. First launch
On the login screen tap **"First-time setup: Create Admin"**. The button disappears once the admin exists.
After that, supervisors and users sign up with **Create account**, and the admin approves them from the **Users** tab.

### 4. Build store apps
```bash
npm install -g eas-cli
eas login
eas build -p android     # .aab for Play Store (or --profile preview for an APK)
eas build -p ios         # needs an Apple Developer account
```
Change `bundleIdentifier` / `package` in `app.json` before you publish.

## Spending reports (charts)
- **Admin:** Dashboard tab shows reports for all expenses.
- **Supervisor and User:** Reports tab (supervisors see the expenses assigned to them, users see their own).
- **Donut chart:** Home / Farm / Other share with amount, % and count.
- **Stacked monthly bar chart:** trend per category.
- **Top 5 vendors** by spend.
- **Filters:** This Month / 3 Months / 6 Months / This Year / All Time, and *All approved* vs *Paid only*.

## Bills and receipts
- Attach by **Camera, Gallery or PDF** (max 10 MB each). Images are compressed before upload.
- The user can attach bills while creating a request or later. The assigned supervisor can attach the vendor bill or payment receipt. The admin can add or remove bills.
- Tap a thumbnail to view it full screen. PDFs open in the phone's PDF viewer.
- Request cards show a 📎 count. Files are stored at `bills/{expenseId}/` in Firebase Storage.

## Email verification (6-digit code)

After signing up or logging in, everyone must **verify their email** before using the app. The database rules also block unverified accounts.
- The app emails a **6-digit code** automatically. The code expires in 10 minutes, can be resent once a minute, and allows 5 tries.
- **Fallback:** "Send verification link instead" uses Firebase's built-in email link and works even before the server functions are deployed.
- The admin's Users screen shows whether each person's email is verified.

**Setup for the code emails** (one time; needs the Firebase **Blaze** plan):
1. Turn on 2-Step Verification for the Gmail account that will send the codes, then create an **App Password** at myaccount.google.com/apppasswords.
2. In `functions/`: `npm install`, then `cp .env.example .env` and set `SMTP_USER=yourgmail@gmail.com`.
3. `npx firebase-tools login`, then `npx firebase-tools functions:secrets:set SMTP_PASS` and paste the 16-character App Password.
4. `npx firebase-tools deploy --only functions:sendEmailOtp,functions:verifyEmailOtp,functions:requestPasswordResetOtp,functions:resetPasswordWithOtp`

## Build 20
- **Personal** expense type (Home / Farm / Child / Personal / Other / Event). Users and supervisors raise it like any request; the **admin** can add **only Personal** expenses (Requests → *Add Personal Expense*). Its "Expense for" items are set in Dropdown Lists → Expense items → Personal.
- **Paying (admin / supervisor):**
  - **Pay in PhonePe** now copies the UPI ID and opens PhonePe; tap *To UPI ID / Number*, paste, pay, come back and confirm. This avoids PhonePe's "security reasons" block on payment links to personal UPI IDs. The direct link is still under *Other ways*.
  - **Already paid? Read SMS & pick the message** reads the phone's last 10 days of SMS on the spot (bank debits, or *All messages*) and fills amount, reference and date from the one you tap. Nothing is uploaded.
  - PhonePe has no API for apps to read its payment history, so that isn't possible; the bank SMS of the payment is the way to pick it up.
- **Bill photos:** if Firebase Storage isn't available (it needs the Blaze plan on new projects, plus published storage.rules), photos are compressed and saved in Firestore instead, so uploads still work. PDFs still need Storage. storage.rules now also lets the supervisor who raised a request on someone's behalf upload.
- **Login with email code (OTP):** on the login screen choose *Email code (OTP)*, get a 6-digit code by email, log in. Needs the Cloud Functions deployed with email (SMTP) set up, and the role below.
  - One-time: Google Cloud console → IAM → find the service account **`<project-number>-compute@developer.gserviceaccount.com`** → Edit → **Add role "Service Account Token Creator"** → Save. Then `firebase deploy --only functions`.
- **Dropdown Lists:** admin can now **Hide** or **Delete** items permanently.
- **Settlements:** admin can **delete** a settlement; its expenses go back to *Processed* to be settled again.
- **App logo & icon** (assets/, applied by app.config.js on top of app.json).
- **Republish firestore.rules** (and storage.rules if you use Storage).

## Child, events, personal expense, received funds (build 19)
- **Child:** the type chips (Education / Hospital / Games / Purchase) are replaced by an **"Expense for"** dropdown of the admin's child expense items (e.g. School fees → amount only; **Stationery** → text box for the items + optional amount). New entry style **Text & optional amount**. Requests with no amount show "As per bill"; the paid amount is entered when processed.
- **Event** is now an **expense type** (no separate Event dropdown). Tap **Event** → choose from the active events you can add to. Opening "Add expense" from an event selects it automatically.
- **Money → Personal Expense** (replaces Pratima): admin chooses **Give to** (a person from the admin's **Persons** list, or any active user / supervisor), amount, date and **What for** (type it or tap a past entry), optionally **Paid from received funds**, then pays with **PhonePe** (UPI ID filled from the person's or user's saved UPI) or records cash / bank / cheque. Users and supervisors see **money given to them**.
- **Money → Received Funds** (admin): record money received (from, amount, date, mode). Shows total received, paid out from it and balance; each entry shows how much is used / left and the payments linked to it.
- **Profile:** everyone can save their **UPI ID** to receive money.
- Older Pratima entries are kept but no longer shown; add **Pratima** as a person and record new payments under Personal Expense.
- **Republish firestore.rules.**

## Smarter expense entry (build 18)
- **Home / Other → "Expense for"** dropdown (the admin's expense items). Each item has an entry style, set in Dropdown Lists (tap the label to change):
  - **Item, qty & rate**, e.g. Groceries: item, quantity, rate (optional). If any rate is missing, enter the total amount.
  - **Item & qty**, e.g. Clothing: item and quantity, plus the total amount.
  - **Amount only**, e.g. Electricity bill, PMC tax.
- **Child → Education:** amount only.
- **Vendor is optional** on requests ("No vendor"). No PO or WhatsApp is sent without a vendor.
- **Fertilizers** have a **default rate** and **unit** (set when adding; pencil to edit); picking a fertilizer fills them in. **Units** are an admin dropdown (Bag and Kg built in).
- **Fertilizer and insecticide POs** (PDF, WhatsApp message, automatic template) show **items and quantities only**, no rates or amounts.
- **Insecticide:** choose the insecticide, then **number of pumps × ml per pump = total ml**. The amount is optional ("as per bill"); the paid amount is entered when processed.
- **Tilling** has its own admin dropdown (**Tilling types**).
- **Admin no longer creates expenses** (removed from Requests, Events and Crops); the admin approves, processes and settles.
- **PhonePe:** payment links no longer carry a note or reference (these trigger PhonePe's "security reasons" block for personal UPI IDs). If PhonePe still blocks it, use **PhonePe: type amount yourself** or **Copy UPI ID & open PhonePe**.
- **Republish firestore.rules** (vendor optional, insecticide amount, new lists). Redeploy functions only if you use automatic WhatsApp.

## Money sections (build 17)
- The **Money** tab opens on a picker: **Lend & Borrow**, **Share Market**, **Pratima**, **Bank SMS**. Nothing is shown or loaded until you choose; only the chosen section's records are fetched. Switch with the chips at the top, or tap *All money sections*.
- **Share Market:** entries for **Invested**, **Withdrawn** and **Current value** (broker, date, payment mode, note). Shows total invested (and this month), withdrawn, net in market, and profit/loss with % from the latest current value.
- **Pratima:** entries for **Given** and **Received back** (purpose, date, payment mode, note). Shows total given (and this month), received back and net given.
- Admin sees everyone's entries (filter by person); others see their own. New collection `moneyEntries`: **republish firestore.rules**.

## Insecticides and labour (build 16)
- **Farm → Insecticide:** choose from an **Insecticides** dropdown (admin adds them in More → Dropdown Lists), with quantity × rate and "Add another insecticide".
- **Farm → Labour cost:** add each labourer with **Labour name**, **Work done** (dropdown from the admin's **Labour work types** list, or Other), **Charge per day** and **Days worked**; the amount is charge × days. Use **Add labour** for more people. The request shows the total, the detail screen and PO list each person with their work.
- New lists in Dropdown Lists: **Insecticides** and **Labour work types**. **Republish firestore.rules** (the new list names must be allowed).

## Harvest, sales and profit (build 15)
- **Mark as Harvested** asks for the **harvest date**, **quantity** (e.g. 5 **Quintal**; units Quintal / Kg / Tonne / Bags / Nos) and **Sold?**:
  - **Not sold yet:** the crop shows *"Harvested · not sold · 5 Quintal in stock"*.
  - **Sold now:** enter the quantity sold, rate (optional; quantity × rate is calculated), amount, buyer and date.
- **Add sale** at any time later, including several partial sales. Stock left updates, and you can't sell more than was harvested. Sales can be removed if entered by mistake, and the harvested quantity can be edited.
- **Profit & loss** on each harvested crop: **Total expense** (that crop's share of approved expenses), **Total return** (sales), **Profit or loss**, plus cost per unit, average sale price and profit per acre.
- The **farm page** (admin) shows total return from crop sales and the farm's profit or loss. Crop cards show *not sold*, *sold ₹X · Y left* or *harvested & sold*.

## Build 14 changes
- **Edit expense:** the admin (any request until it's paid or settled) and supervisors (requests assigned to them or raised by them) can tap **Edit Expense** to change the title, vendor, date, details, items, quantities, rates and the amount. Each edit is recorded in the timeline, and "Last edited" is shown.
- **PO as PDF:** on an approved request, **Vendor WhatsApp → Send PO as PDF** creates a purchase-order PDF (PO number, vendor, all items with quantity × rate, total, instructions) and opens the share sheet. Choose **WhatsApp → vendor chat**. "Send as message" is still there.
- **Reports:** charts are hidden by default. You see the category totals, and can open **Show chart** to pick one: category share, monthly trend & top vendors, farm types or child types.
- **Money:** "Net position" removed, with smaller amounts in the To receive / To pay boxes.
- **Farms tab:** **Farms** and **Crops** are collapsible sections; tap to open. Crops has filters: Growing, Harvest in 30 days, Harvested, All. On a farm's page, its crops are also in a collapsible section.

## Pay vendors with PhonePe / UPI (build 13)
- **Where:** the supervisor's **Record vendor payment** and the admin's **"I'll process it myself"**.
- **Pay ₹X with PhonePe:** opens PhonePe with the vendor's UPI ID, the amount and a note already filled in. On Android, when PhonePe returns, the result (success or failure, plus the UPI transaction ID) is read automatically and the payment is recorded: amount, mode "UPI (PhonePe)" and reference. **Other UPI app** opens the phone's chooser (GPay, Paytm, BHIM…).
  - Needs the vendor's **UPI ID** (Vendors → Edit), e.g. `98xxxxxx10@ybl` from the vendor's PhonePe profile.
  - If the app can't tell the result (some UPI apps don't report it, or on iPhone), it asks *"Did the payment go through?"* and lets you enter the UPI reference.
  - Some personal UPI IDs refuse payments started from another app with a preset amount. In that case pay in PhonePe directly and use the bank SMS option below.
- **Already paid? Pick from bank SMS:** PhonePe doesn't share its history with other apps, but every UPI payment produces a bank debit SMS, which the app reads. Pick that transaction and the amount, UPI reference and date fill in. The bank transaction is marked **Linked to expense**, so the admin isn't asked to add it again.

## Look & feel (build 11)
- **Date pickers:** tap any date to open the phone's calendar, instead of typing it.
- **Searchable dropdowns** for vendors, items, fertilizers, crops, children, supervisors, events and "Request for". Short lists (category, payment mode) stay as buttons.
- **New Request** is laid out in numbered steps (What · Items · Vendor & details · Payment · Bills), with the **total and Submit button fixed at the bottom**.
- **Refreshed cards:** a status colour stripe, category icon, bold amount and date, and tags for event, crop and supervisor.
- **Home header** for users and supervisors: greeting, tap-to-filter counts and a big **New Expense Request** button.

## Line items (quantity × rate) and multi-crop / multi-fertilizer requests

Every request is made of **lines**: **item** (from a dropdown, or "Other…" to type one) · **quantity** · **unit** · **rate**. With quantity and rate the line amount is calculated; otherwise type the amount. The request **total** is the sum of all lines, so one combined request goes for approval.
- **Farm → Fertilizer:** the item dropdown lists the admin's **fertilizers**. Tap **Add another fertilizer** for more, and **Add another crop** to add a section for another crop with its own fertilizers.
- **Other expense types:** the item dropdown lists the admin's **expense items** for that category (Home, Farm, Child, Other). Farm expenses of any type can also be split by crop.
- The title is optional; it defaults to the item names (e.g. "Fertilizer: Urea, DAP · 2 crops").
- The expense screen lists every line grouped by crop. Crop and farm totals count only their own lines, and reports split fertilizer spending per fertilizer.
- **Admin:** More → Dropdown lists → **Expense items** → choose the category, then add or remove items.

## Admin delete
The admin can permanently delete an **expense** (with its bills; a pre-funded expense's amount goes back to the supervisor's advance), a **farm** (with its crops) or a **crop**, from their screens. A confirmation is shown first. Expenses already recorded keep the farm or crop name.

## Dropdown lists (farm expense types, fertilizers, children)

- **Farm expense type** (required for Farm expenses): built-in **Fertilizer, Labour cost, Insecticide, Tilling**, plus any you add. Choosing **Fertilizer** shows a **Fertilizer** dropdown (Urea, DAP… as added).
- **Child** expenses: pick the **child** from a dropdown (no typing) plus the type (Education / Hospital / Games / Purchase).
- **Dropdown Lists screen:** admin uses More → Dropdown lists; admin and supervisors also reach it from the Farms tab.
  - Farm expense types: **admin and supervisors** can add.
  - Fertilizers and children: **admin only**.
  - Removing an item hides it from the dropdown; existing expenses keep their value, and removed items can be restored.
- Reports add a **Farm expenses by type** card, with a per-fertilizer breakdown.

## Supervisor requests

Supervisors have everything users have, plus:
- **Their own requests:** Tasks → **New Expense Request**, for any expense (event and crop optional).
- **On behalf of a user:** the admin first grants users to the supervisor (More → Users & Supervisors → supervisor → **Grant users**). The request form then shows **Request for → (granted user)**. The database rules block requests for users who aren't granted. The request belongs to that user and shows in their My Requests, marked "raised by (supervisor)". Both of them can follow it, reply to "Need More Info", attach bills, or cancel while it's pending.
- Tasks → **My requests** lists both kinds. Approval works the same as for user requests.

## Admin decision: process yourself, or assign with pre-fund / post-fund

On a pending request the admin chooses **who will process it**:
- **I'll process it myself:** enter the amount, payment mode and reference, then **Approve & Mark Paid**. The expense becomes **Paid**, with no supervisor or settlement step.
- **Assign to supervisor:** pick a supervisor (each shows their available advance), then choose the settlement:
  - **Pre-fund (from advance):** only offered when the supervisor's **available** advance covers the amount. The supervisor pays from it. When they mark it paid, the amount is deducted from their fund automatically and the expense is **Settled**, with no reimbursement needed.
  - **Post-fund (reimburse later):** the supervisor pays from their own money, then the admin reimburses them from **Settlements** as before.

### Supervisor funds (advances)
- **Admin:** More → **Supervisor funds** (also linked from Settlements). Each supervisor shows **Balance** (given − spent − returned), **Reserved** (pre-funded expenses approved but not paid yet) and **Available** (balance − reserved).
- Open a supervisor to **Give funds** or **Record return** (amount, mode, reference, note), and see the full history. Spending entries link to their expense. Admin can delete wrong give/return entries.
- **Supervisor:** Settlements tab → **My advance fund** shows their balance and history.
- A negative balance means the supervisor spent more than the advance (the admin owes the difference).

## Need more information (admin)

On a pending request the admin has three choices: **Approve**, **Reject** or **Need More Info**.
- **Need More Info**: the admin writes what's missing (e.g. "attach the bill", "confirm quantity"). The request goes back to the requester with status **Needs Info** and the question highlighted at the top.
- The requester taps **Send Reply & Resubmit**. They can correct the title, amount or details and attach bills, and the request returns to the admin as **Pending** with the reply shown.
- The admin can still approve or reject while waiting. The full question-and-answer exchange stays in the request's timeline. Filters: **Needs Info** on the admin's Requests tab and on My Requests.

## Forgot / change password

- **Login → "Forgot password?"**: enter your email to get a **6-digit code**, then enter the code and a new password. The code expires in 10 minutes and allows 5 tries. It doesn't reveal whether an email has an account. Other devices are signed out after a reset.
- **"Email me a reset link"**: Firebase's built-in reset email. Works with no extra setup.
- **My Profile → Change password**: for people who are logged in. It asks for the current password first.
- Deploy with the other email functions:
  `npx firebase-tools deploy --only functions:sendEmailOtp,functions:verifyEmailOtp,functions:requestPasswordResetOtp,functions:resetPasswordWithOtp`
- **Phone (SMS) codes** aren't included. They need a paid SMS provider (and DLT registration in India), or WhatsApp authentication templates.

## Crop expenses

Once a crop is registered, the **admin, users and supervisors** can add expenses for it (seeds, fertilizer, labour…):
- Open the crop and tap **Add Expense for this Crop** (the category is set to Farm). Or, in any new Farm expense, pick the crop from the **Crop** list.
- User and supervisor expenses go to the admin for approval as usual. The admin chooses **Already paid** or **Send to supervisor**.
- The crop screen shows the **total spent on the crop** (admin: everyone's; others: their own) plus pending amounts and the list of expenses. The farm screen shows the admin the total for all its crops.
- Expense cards show the crop tag, e.g. "🌱 Paddy · Riverside Farm (FARM-01)".
- The admin can also add any expense directly from **Requests → Add Expense**.

## Events (marriage, functions, trips…)

- **Admin creates an event** (Events tab → *Create Event*): type (Marriage / Function / Travel Trip / Other), name, start and end dates, location, optional **budget**, description.
- **Access:** the admin picks which **users and supervisors** can use the event. Only those people can see it and add expenses to it. This is enforced by the database rules, so nobody else can add to an event even with a modified app. Access can be changed at any time by editing the event.
- **Adding expenses to an event:**
  - **User / supervisor:** open the event → *Add Expense to Event*. It goes to the admin for approval like any request, then to a supervisor for processing. Users can also choose an event on the normal *New Expense Request* form.
  - **Admin:** open the event → *Add Expense*, then choose **Already paid** (with payment mode) or **Send to supervisor** (assigned straight away, and the WhatsApp order goes to the vendor if set up).
  - **Admin can attach any existing expense** to an event (or remove it) from the expense's detail screen. Bank SMS transactions can be attached while approving.
- **Event view:**
  - **Admin:** total spent vs budget (over or under), amount awaiting approval, breakdown by category and by person, all of the event's expenses.
  - **Members:** see the event and their own expenses in it.
- **Mark Event Completed** stops new expenses being added; it can be reopened. Expense cards show the event name. The admin dashboard shows the number of active events.

- **Who can see the expenses:** by default each member sees only the expenses they added. In **Edit Event → Can see all expenses of this event**, the admin picks members (or **All members**) who can see **every** expense of the event, with the budget-and-spending summary. Changing it updates access straight away.

**Tabs now:**
- Admin: Dashboard · Requests · Events · Money · Farms · More (Settlements, Users, Vendors, Bank SMS, WhatsApp)
- Supervisor: Tasks (includes "Raised by me") · Events · Settlements · Farms · Money · Reports
- User: My Requests (with *New Expense Request* button) · Events · Farms · Money · Reports

## Lend & borrow (Money tab)

Track money you **lent** to or **borrowed** from a **bank, friend/relative or anyone else**, with or without interest.

- **Who:** the admin, supervisors and users can all create entries. The **admin sees every record** (and can filter by who created it). **Users and supervisors see only the records they created.** This is enforced by the database rules, not just the app.
- **Entry fields:** lent or borrowed, party type (Bank / Friend / Other), name, phone, amount, date given or taken, optional due date, notes.
- **Interest:**
  - No interest, Simple, or Compound
  - Rate per month (e.g. 2 = "₹2 per ₹100 per month", common for private loans) or per year (banks)
  - The form previews the monthly and yearly interest
- **Repayments:** record each amount received back (lent) or paid (borrowed) with a date and note. Interest is calculated on the running balance between payments, and each payment clears interest first, then principal.
- **Live balance:** outstanding = principal left + unpaid interest, plus total interest and amount repaid. Entries past their due date show **Overdue**.
- **Summary:** total to receive, total to pay, and net position. Filter by All / Lent / Borrowed / Overdue / Closed, and search by name.
- **Actions:** edit, close (settled or waived), reopen, delete. Call or send a WhatsApp reminder to the person in one tap.
- The admin dashboard shows the lend and borrow totals.

**Tabs:** the admin's Users and Vendors moved into a new **More** tab (together with the Bank SMS and WhatsApp review queues), making room for **Money**. Users and supervisors: the **Bank** tab is now inside **Money**.

### Monthly EMI loans
- When creating a lend/borrow entry, choose **Repayment → Monthly EMI** and enter the **interest rate (% per year)**, **tenure (months)**, **EMI date (day of month)**, **first EMI date** and optional **loan/account number**. The EMI is calculated on a reducing balance; change it if your bank's EMI differs slightly.
- **The day after each EMI date** the app pops up (for the person who created the loan): *"Was the EMI deducted?"*
  - **Yes:** confirm the amount (and any **extra** paid towards principal). Interest and principal are split, outstanding principal and remaining tenure update, and the loan closes automatically when fully repaid.
  - **Not yet, remind me tomorrow**
  - **Missed this month:** that month's interest is added to the outstanding amount and the tenure recalculated.
- The loan screen shows EMI, next due date, outstanding principal, remaining months and account number. You can record an **extra payment** at any time (tenure reduces).
- **Admin: Change interest rate.** Choose **Keep EMI, change tenure** (default) or **Keep tenure, change EMI**, with a preview before saving. Every EMI, missed EMI, extra payment and rate change is listed in the loan's history.

## Money management: bank SMS → expenses

**Flow**
1. **Bank SMS is read on the phone** (Android, automatically when the app opens, or with *Sync Now*), or **pasted** (any phone, including iPhone).
2. Only **debit alerts** are kept. OTPs, credits, offers, bill reminders and failed or declined payments are ignored. Personal messages never leave the phone.
3. Each debit becomes a **bank transaction awaiting admin**, with the amount, who it was paid to, the bank, the last digits of the account, UPI/Card/ATM, the reference number and a **suggested category** (e.g. "Fertilizers" → Farm, "School" → Child · Education, "BESCOM" → Home).
4. The **admin** opens it (Dashboard → *Bank payments to review*), checks the original SMS, **edits any field** (category, type, title, amount, date, vendor, payment mode, description), then:
   - **Approve & Add Expense** creates the expense in the chosen category with status **Paid (Bank)**. No supervisor processing or settlement is needed, because the money has already left the bank. It appears in requests, reports and charts straight away, and bills can be attached.
   - **Reject** with a reason (personal, duplicate, own transfer, and so on).
5. The same SMS is never imported twice, even if it's synced from two phones or synced and also pasted.

**Where:** users and supervisors use the **Bank** tab. The admin uses Dashboard → *Bank payments to review*, and can also sync or paste their own bank SMS there.

### Platform notes (important)
- **iPhone:** Apple doesn't allow any app to read SMS. iPhone users paste the message instead (copy it in Messages and paste it into the Bank tab; several messages can be pasted at once, separated by a blank line).
- **Android:** automatic reading uses a small built-in native module (`modules/sms-reader`), so it **doesn't work in Expo Go**. Build the app once:
  ```bash
  npm install -g eas-cli && eas login
  eas build -p android --profile development   # dev build (use with `npx expo start`)
  eas build -p android --profile preview       # installable APK for your family/team
  ```
  (Or `npx expo run:android` if Android Studio is installed.) On first use, tap **Allow & Sync Bank SMS** and grant the permission.
- **Google Play:** apps that read SMS must submit Google's *Permissions Declaration* (the "SMS-based money management" use case). Installing the APK directly (preview build) needs no Play approval.
- The first sync looks back 30 days. After that, only new messages are read.
- The parser handles common formats from SBI, HDFC, ICICI, Axis, Kotak, Canara and other Indian banks, including UPI and card alerts. If a bank's format is missed, paste one example SMS and the parser in `src/utils/bankSms.js` can be extended.

## Child expenses
- New **Child** category. When a user picks it, they must choose the type: **Education, Hospital, Games or Purchase**. They can also add the child's name; names used before appear as one-tap chips.
- Cards and details show e.g. "Child · Education (Aarav)". WhatsApp orders to vendors include the type.
- Reports show Child in the donut and monthly charts, plus a **Child expenses by type** breakdown (and per child, when there's more than one).
- **Admin:** open each vendor who serves child expenses (schools, hospitals, shops) and tick **Child** under "Serves categories". New vendors have all categories ticked by default.
- To add more types later, edit `SUBCATEGORIES` in `src/theme.js`, plus the list in `firestore.rules` and `SUB` in `functions/index.js`.

## Farm and crop management

**Farms (admin only):** Farms tab → *Register New Farm*
- **Farm ID** (e.g. `FARM-01`): unique, and can't be changed later
- **Farm name**, **farm size** with a unit (Acres / Hectares / Guntha), plus optional location and notes
- The admin can edit a farm or mark it inactive. Crops can't be added to an inactive farm.

**Crops (user, supervisor or admin):** Farms tab → *Register a Crop*, or open a farm → *Register Crop on this Farm*
- **Farm** (choose from active farms), **crop name** (type it or tap a suggestion such as Paddy or Sugarcane), optional variety and area
- **Crop start date** and **duration**: tap a preset (1 month to 1 year) or type the number of days
- **Expected completion date** is calculated automatically. You can also type a date and the duration updates to match.
- The area can't exceed the farm's free land (farm size minus other growing crops).
- The person who registered a crop, any supervisor, or the admin can edit it, **Mark as Harvested** (with the actual harvest date) or **Cancel** it.

**Farms tab overview:** number of farms, crops growing, harvests due in the next 30 days. Each farm shows its crops and how much land is under crop, and an *Upcoming harvests* list flags overdue crops in red.

## WhatsApp purchase orders and bills from vendors

**How it works**
1. When the admin approves a request, the vendor automatically gets a WhatsApp **purchase order** with an order number (e.g. `PO-1A2B3C`), the item, the amount and the category.
2. The vendor **replies to that message** with a photo or PDF of the bill.
3. The bill is saved straight onto the expense in the app, marked "Vendor (WhatsApp)", and the vendor gets a ✅ confirmation.
4. If the vendor has several open orders and didn't reply to a specific one (and didn't write the order number in the caption), the bill goes to **Admin → Dashboard → WhatsApp bills to match**. The admin attaches it to the right order with one tap.
5. The request screen shows whether the order was sent, delivered or seen. The admin and the assigned supervisor can **Send or Resend the order on WhatsApp** at any time while it's open.

Each vendor has a **WhatsApp number** and an on/off switch in Vendors → Edit.

### Setup (one time)

**A. Meta / WhatsApp Business**
1. Create a Meta Business account at business.facebook.com, then go to developers.facebook.com → **Create App → Business**, and add the **WhatsApp** product.
2. Add and verify your business phone number. It must not be in use on the normal WhatsApp app.
3. Go to WhatsApp Manager → **Message templates → Create**. Category: **Utility**. Name: `purchase_order`. Language: English. Body:
   ```
   Hello {{1}}, you have a new purchase order {{2}} from {{3}}.
   Item: {{4}}
   Amount: ₹{{5}}
   Category: {{6}}
   Please supply the items and reply to this message with a photo or PDF of the bill.
   ```
   Wait for approval (usually minutes). If you use a different name or language, set it in `functions/.env`.
4. Go to Business Settings → **System users**. Create an admin system user, assign it the app and the WhatsApp account, and **generate a permanent token** with the `whatsapp_business_messaging` and `whatsapp_business_management` permissions.
5. Note the **Phone number ID** (WhatsApp → API Setup) and the **App secret** (App settings → Basic).

**B. Deploy the Cloud Functions** (the Firebase project must be on the Blaze plan)
```bash
npm install -g firebase-tools
firebase login
# put your project id in .firebaserc
cd functions && npm install && cp .env.example .env   # edit .env: phone number ID, business name
firebase functions:secrets:set WHATSAPP_TOKEN          # paste permanent token
firebase functions:secrets:set WHATSAPP_APP_SECRET     # paste app secret
firebase functions:secrets:set WHATSAPP_VERIFY_TOKEN   # type any random string, remember it
cd .. && firebase deploy                               # deploys functions + firestore & storage rules
```
The deploy output shows the `whatsappWebhook` URL.

**C. Connect the webhook**
In the Meta App → WhatsApp → **Configuration → Webhook**:
- Callback URL: the `whatsappWebhook` URL
- Verify token: the same random string as above
- Then **Subscribe** to the `messages` field.

**Test:** add yourself as a vendor with your own WhatsApp number, approve a request for that vendor, reply to the message with a photo, and watch it appear in the app.

**Notes**
- Order messages use your approved template, so they work even if the vendor has never messaged you. Meta charges a small fee for each business-initiated (template) message; vendor replies and the bill confirmations are free.
- The region is `asia-south1` (Mumbai) in both `functions/index.js` and `src/firebase.js`. Keep these the same, and close to your Firestore location.
- Logs: `firebase functions:log`.

## Project structure
```
App.js                      app root
firestore.rules             database security rules (single admin, approvals, workflow, bills)
storage.rules               file storage rules for bill uploads
firebase.json / .firebaserc deploy config
functions/index.js          WhatsApp: send order, receive bills (webhook), resend, inbox
src/firebase.js             Firebase config (edit this)
src/theme.js                colours, categories, statuses, payment modes
src/services/db.js          all database operations
src/navigation/             role-based navigation
src/screens/auth/           login, register, admin setup, waiting for approval
src/screens/admin/          dashboard, requests, users, vendors, settlements
src/screens/supervisor/     tasks, settlements
src/screens/user/           my requests, new request
src/components/SpendCharts.js  donut + monthly bar charts and report
src/components/Bills.js     bill picker (camera/gallery/PDF) and viewer
modules/sms-reader/         Android native module that reads the SMS inbox
src/utils/bankSms.js        bank SMS parser (amount, merchant, bank, category guess)
src/services/sms.js         permission, sync, auto-sync
src/utils/loan.js           interest / outstanding calculation
src/screens/events/         events list, create/edit with access, event detail & budget
src/screens/funds/          supervisor funds overview and ledger
src/components/AdminDecision.js  approve (supervisor pre/post fund or self), reject, need info
src/screens/money/          lend & borrow list, entry form, detail with repayments
src/screens/bank/           Bank tab (sync / paste / list) and admin review & approve
src/screens/farm/           farms list, farm detail, register farm, register/edit crop
src/screens/common/         expense detail (approve, process, pay, bills), reports, profile
```

## Notes
- Currency is INR (`src/utils/format.js`, `CURRENCY`).
- Tablets show 2–3 column layouts, and the request detail screen shows details and actions side by side.
- Every request keeps a full timeline: who did what, when, and with what note.
- Possible next steps: track income (credit SMS) and bank balance, monthly budgets per category, link farm expenses to a farm and crop (cost per crop), harvest yield and sales, WhatsApp alerts to users and supervisors, push notifications (expo-notifications), CSV/PDF export of reports, and supervisor advance or float tracking.
