# Onboad

The operating system for growing businesses: work, goals, messages, customers, documents and money records in one place. This repository is the front end only. There is no server yet.

## Run it

```bash
npm install
npm run dev      # http://localhost:3000
npm run build    # type-check, then build to dist/
npm run preview  # serve the build
```

The landing page is at `/`. The product opens from Sign in, or directly at `/dashboard`.

## What is inside

Each company has its own space at `/o/<company>/...`, with five main areas:

| Area | Pages |
| --- | --- |
| Home | Today, approvals |
| Work | Tasks, projects, calendar, goals, quarterly review, onboarding |
| Messages | Team rooms and direct messages, with threads, search and safe sharing |
| Finance | Overview, transactions, bank matching, import, invoices, receipts, budgets, expense requests, activity profit, payroll, my pay, statements |
| More | Customers, support, people, documents, contracts, smart tables, resource library, team reports, rules, settings |

Finance only records money that has already moved. It does not take or send payments.

## Sample data

Two sample companies ship with the app: `mecurixtech` and `kestrel-foods`. Every change is saved in the browser with `localStorage`, so nothing leaves the device. Settings, Sample data puts everything back.

To see the app as another role, open the account menu at the top right and pick a person. Roles hide pages and actions in the interface only. **They are not security.** A server has to enforce the same rules before real data goes in.

## Where things are

| Path | What it holds |
| --- | --- |
| `src/pages/workspace/` | One file per page |
| `src/components/shell/` | Sidebar, top bar, search, phone navigation |
| `src/components/ui/` | Shared pieces: panels, tables, charts, dialogs |
| `src/context/WorkspaceContext.tsx` | Loads and saves the company data, applies the role |
| `src/lib/actions.ts` | Every change to the data, with its permission check |
| `src/lib/finance.ts`, `goals.ts`, `rules.ts`, `formula.ts` | The calculations |
| `src/lib/access.ts` | Roles and permissions |
| `src/data/seed*.ts` | The sample companies |
| `src/styles/` | Workspace styles |

Money is stored as whole kobo (or cents), never as decimals.

## Built with

React 18, TypeScript, Vite, React Router, Framer Motion and Lucide icons.
