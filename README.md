# Relay · MCP-powered AI assistant

Relay turns a sales question into a report. Ask “Analyze last month’s sales and create a report” and the assistant selects tools, reads orders from PostgreSQL, compares revenue with the previous month and ranks products and regions. Follow up with “What about October 2026?” to change the reporting month.

![Relay dashboard with sample data, selectable revenue bars and report actions](docs/dashboard.png)

The screenshot shows the built-in offline dataset. The hosted demonstration uses a separate synthetic dataset in Neon.

## Features

- Discover MCP tools at runtime, inspect the tools used for each answer and revisit recent conversations.
- Compare monthly revenue, growth, order count and average order value. Switch the chart between regions, products and sales channels. Select a bar to see its revenue share.
- Download a text report in chat or a one-page PDF with charts from **Dashboard**.
- Request two Groq recommendations based on aggregate sales figures. Review suggestions before acting on them.
- Preview a Slack summary or Google Sheets export, then confirm the exact destination and values. Each confirmation expires after two minutes and works once.
- Run the same MCP tools over standard input/output for another MCP client.

## Architecture

~~~mermaid
flowchart LR
  UI[Browser] --> HTTP[Node.js session gate]
  HTTP --> Chat[Chat planner]
  Chat <--> Groq[Groq]
  Chat --> Client[MCP client]
  Client -->|listTools and callTool| Server[MCP server]
  Server --> Sales[Sales calculations]
  Sales --> DB[(Neon or PostgreSQL)]
  Server --> CRM[HubSpot deals]
  Server --> Slack[Slack history]
  Server --> Sheets[Sheets preview]
  HTTP --> Dash[Dashboard]
  Dash --> Sales
  Dash --> PDF[PDFKit]
  Dash -->|Aggregates on request| Groq
  Dash --> Preview[Delivery preview]
  Preview -->|Confirmed| Delivery[Slack post or Sheets append]
~~~

The Node.js server connects the MCP client and server through the SDK's in-memory transport. Groq returns a JSON plan with a month and tool names. The application validates those names against the discovered catalog. JavaScript calculates totals from order records. The model does not generate SQL. The dashboard uses the same sales data directly. Write actions are outside the model’s tool catalog.

## Connections

| Service | How Relay connects | What it does |
|---|---|---|
| Groq | HTTPS chat completions using a server-side API key and openai/gpt-oss-20b | Plans tool calls and generates dashboard recommendations |
| Neon PostgreSQL | Parameterized queries through Neon’s HTTPS SQL API, cached for 30 seconds | Reads monthly orders in USD |
| Google Sheets | Service account with signed JWT and automatically renewed OAuth tokens | Reads A1:F30 and can append summary rows to the first tab |
| Slack | Bot token and fixed channel ID | Reads ten recent messages and can post a confirmed summary |
| HubSpot | Service key with crm.objects.deals.read | Retrieves up to 20 deals with names, stages and amounts |
| Railway | Docker container running Node 24 with environment variables | Hosts the password-protected application |

The **19 MCP tools** comprise 15 sales metrics, one report builder and three optional connectors. The local demo starts with 16. CRM pipeline figures, messages and spreadsheet previews remain separate from booked sales.

## Verified results

The December 2026 deployment used 10,000 simulated orders. These results illustrate the application and do not represent actual business performance.

| November 2026 metric | Result |
|---|---:|
| Orders | 392 |
| Revenue | $487,244.94 |
| Average order | $1,242.97 |
| Previous month revenue | $510,297.22 |
| Month-over-month change | −4.5% |

The report matched a direct database query. The hosted app returned 19 tools, generated a one-page PDF and produced live Groq recommendations. HubSpot returned all five imported sample deals totaling $34,000 during import verification. Hosted Slack, Sheets and HubSpot reads passed. Slack posting and Sheets appending were tested with mocks only.

## Run locally

Use Node.js 24.5+ and npm. No credentials are needed for the offline demo.

~~~bash
git clone https://github.com/HarshitManhas/MCP-powered-AI-assistant.git
cd MCP-powered-AI-assistant
npm ci
cp .env.example .env
npm start
~~~

Open http://127.0.0.1:3000. Try **Monthly sales report**, **Dashboard**, or **Tools**. For standalone MCP use `node --use-env-proxy server.mjs --stdio` from the project directory.

## Configure live services

Set only the integrations you need in .env and restart. Keep secrets out of Git.

1. Set RELAY_PASSWORD to a random password of at least 16 characters. Production requires it. Local loopback mode permits a blank password.
2. Set GROQ_API_KEY and optionally GROQ_MODEL. Without a key, chat uses keyword planning. A 401 from Groq switches chat to local mode until a restart. AI recommendations require a valid key.
3. Set DATABASE_URL to a read-only PostgreSQL connection. Use one row per order in sales with sold_at (UTC date), amount (numeric USD), region, product, rep, customer and channel (text). Set SALES_DEMO=1 for synthetic Neon records and 0 for real data. For a new empty Neon demo branch only, review seed.mjs, replace both target placeholders and run `node --use-env-proxy --env-file=.env seed.mjs` with temporary table-creation permission. The transaction aborts if public.sales exists. Restore read-only access afterward.
4. Enable the Sheets API, set SHEET_ID, and put the service account JSON in secrets/google.json. Alternatively set GOOGLE_SERVICE_B64 to the base64-encoded JSON in a managed secret store. Viewer access supports reading. Editor access is required to append. Use a dedicated sheet.
5. Set SLACK_TOKEN and CHANNEL_ID. Invite the bot to the public channel. Grant channels:history for reading and chat:write for posting.
6. Set HUBSPOT_TOKEN to a HubSpot service key with deal read access.

## Deployment and operations

Deploy this Dockerfile as a Railway service. Set production secrets in service variables, configure /health as the health check and generate an HTTPS domain. Railway supplies PORT. The hosted demonstration was deployed from a clean source upload. Connect GitHub separately if you want automatic deployment on push.

For optional monthly Slack delivery, run monthly.mjs from a trusted scheduler on the first day of each month (for example, cron `0 9 1 * *` in UTC). Supply RELAY_URL and RELAY_PASSWORD to the job. Run `node monthly.mjs` without AUTO_SLACK_CHANNEL for a dry run. Setting AUTO_SLACK_CHANNEL to the exact configured channel ID explicitly enables posting the previous month’s summary. Schedule only once. Separate executions can send duplicate messages.

This is a single-workspace app. Sessions last eight hours and are held in memory. Restarts clear sessions and pending deliveries. Use a single replica. The browser stores up to 30 conversations locally. Sign out to clear them. Prompts and brief prior context go to Groq when configured. Recommendations send aggregate values and category names. Review access controls, retention and monitoring requirements before using sensitive production data.

## Tests

Run `npm test` with Chromium installed. Set CHROME to its executable path if it differs from /usr/bin/chromium. Tests use local fixtures and simulated provider responses. They cover tool discovery, report downloads, follow-up context, desktop and mobile flows, authentication, charts, Google token renewal, delivery confirmation and duplicate confirmation rejection.
