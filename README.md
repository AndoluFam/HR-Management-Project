This project is something inspired by my time working in hospitality, and seeing people usually coming up to me and asking me for my schedule, and they have to grab my ID & their ID, and go to the manager to ask them to formally swap a shift was incomprehensible to me. Therefore, I wanted to try creating a bot that can act as like a witness between two employees, and so just notify the manager that there's a request for shift swapping. I hope that this could possibly be roll out for small family business that find it too bothersome to buy and set up a full-HR comprehensive program. This should be like quick and easy. But since I don't have a way to implement it yet, so I put it here. Thanks for reading so far, and I hope you can reproduce what I did!

## HR-Management-Project Phase 1-6

📅 Employee Scheduling & Decision Support System (DSS) or A.K.A 🤖 Scheduling Witness Bot (MVP)
Product: A chat-first automated auditor for shift reminders and swap approvals.Mission: Reduce no-shows by 40% and eliminate "he-said-she-said" scheduling disputes.

### 1. The New Architecture (Mental Model)
* **The Ear:** A webhook (e.g., Twilio/Slack API) that receives "Incoming Messages."
* **The Brain:** A "Parser" that decides if a message is a `CONFIRM`, a `SWAP REQUEST`, or just noise.
* **The Hands:** An API that updates the database and sends SMS replies.

**Product:** A chat-first automated auditor for shift reminders and swap approvals.
**Mission:** Reduce no-shows by 40% and eliminate "he-said-she-said" scheduling disputes.

### 2. ⚡ Quick Start (The "Genesis" Protocol)

**1. Clone & Config**

```bash
git clone https://github.com/your-repo/witness-bot.git
cp .env.example .env
# 🛑 Required Keys: DB_URL, TWILIO_SID, TWILIO_TOKEN (or generic SMS provider)

```

**2. The "Witness" Schema**

```bash
npm run db:migrate
# Creates: Users, Shifts, SwapTickets, AuditLogs

```

**3. Inject Scenarios (Seeding)**
*Do not just seed users. Seed **Active Conversations**.*

```bash
npm run db:seed:scenarios
# Creates:
# - Employee A (Scenario: Has shift tomorrow, needs reminder)
# - Employee B (Scenario: Willing to swap)
# - Shift #123 (Status: 'Pending Confirmation')

```

**4. The "Local Ear" (Webhook Tunnel)**
*Since this is a bot, you need the internet to reach your localhost.*

```bash
ngrok http 3000
# Copy the https URL -> Paste into Twilio/SMS Provider Webhook Settings

```
**5. Command Parser & State Machine (The Brain)**

Strict Mode: We do not use fuzzy AI matching for the MVP. We use Regex-based command extraction to ensure 100% accuracy.

Commands:

CONFIRM SHIFT <shift_code>: Marks attendance.

SWAP <shift_code> @<phonename>: Initiates the "Swap Ticket" workflow.

CONFIRM SWAP <ticket_code>: The "Witness" step (User B consents).

PREF REMIND=<LOW|HIGH>: User updates their notification settings.

**6. The Scheduler Worker (The Heartbeat)**

Technology: BullMQ (Redis-based queue) or Node-Cron.

Responsibilities:

T-Minus Check: Runs every 15 mins. Finds shifts starting in 24h, 2h, or 30m.

Preference Filter: Before sending, checks User.Preference_Remind. If "LOW", skips T-24h.

Escalation Logic: If Shift.Confirmed == False and Time < T-1h, trigger "Manager Alert."

**7. Manager Web Interface (The Control Room)**

Stack: Next.js + Simple Auth (Sessions).

Core Pages:

/inbox: List of Pending_Approval swap tickets.

/audit: Read-only view of the SMS log for any disputed shift.

/rules: Global toggles (e.g., "Max Swaps per Week = 3").
---

### 🏗️ Core Logic Modules

* **`/reminders` (Cron Job):** Runs hourly. Checks `Shifts` where `Start_Time - Now = 24h`. Queues SMS.
* **`/webhook` (The Listener):** The single entry point for all user replies.
* **Parser:** "Is this a `CONFIRM` or a `SWAP`?"
* **State Machine:** Checks `AuditLog` to see what step the user is on.


* **`/tickets` (The Manager View):** A simple web view for Managers to click "Approve/Deny."

---
