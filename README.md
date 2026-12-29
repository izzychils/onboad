# Onboad

Live site: [www.onboad.com](https://www.onboad.com/)

The operating system for growing businesses: work, goals, messages, customers, documents and money records in one place. This repository is the front end. It talks to the Onboad backend, or runs on a sample company when there is no backend.

## Run it

```bash
npm install
npm run dev      # http://localhost:3000
npm run build    # type-check, then build to dist/
npm run preview  # serve the build
```

The landing page is at `/`. The product opens from Sign in.

## Connect it to the backend

Copy `.env.example` to `.env.local` and set the address of the backend, without `/api/v1`:

```bash
VITE_API_URL=http://localhost:8000
```

Restart `npm run dev` after changing it. On Vercel, set the same variable in the project's settings and deploy again. The address is built into the site, so it is not a secret.

Two things have to be true on the backend:

- `CORS_ORIGINS` lists the address of this site, such as `http://localhost:3000`.
- The site and the API share a parent domain, such as `www.onboad.com` and `api.onboad.com`. The sign-in cookie is not sent otherwise.

Signing in sets a cookie that JavaScript cannot read. Nothing about signing in is kept in the browser's storage.

### Pages the backend does not cover yet

The backend covers steps 0 to 7 so far: sign-in, people, work, goals, customers and all of Finance up to the statements. These pages wait for a later step: messages, support, documents, contracts, smart tables, the resource library, rules, the search page, activity profit, payroll and my pay.

On a connected site they are marked "Soon" and say what is coming. They never show example records. The list is in `src/lib/later.ts`. Once the backend covers a page, connect it and delete its line there, and the menu, the New button and search include it again.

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

## Sample mode

Leave `VITE_API_URL` empty and the site runs on two sample companies, `mecurixtech` and `kestrel-foods`. The same calls are answered by a small stand-in inside the browser (`src/demo/`), which follows the backend's rules. Changes are saved in the browser with `localStorage`, so nothing leaves the device. Settings, Sample data puts everything back.

To see the app as another role, open the account menu at the top right and pick a person. This is only possible in sample mode.

Roles hide pages and actions in the interface. The backend decides what is really allowed.

## Where things are

| Path | What it holds |
| --- | --- |
| `src/pages/auth/` | Sign-up, sign-in, two-factor, invitations, companies, account security |
| `src/pages/workspace/` | One file per page |
| `src/components/shell/` | Sidebar, top bar, search, phone navigation |
| `src/components/ui/` | Shared pieces: panels, tables, charts, dialogs, forms |
| `src/lib/api/client.ts` | The one function that calls the backend, and how refusals are read |
| `src/lib/api/query.ts` | `useApi` and `usePages`: loading, keeping and refreshing answers |
| `src/types/api.ts` | The shape of every answer |
| `src/context/SessionContext.tsx` | Who is signed in |
| `src/context/WorkspaceContext.tsx` | The company on screen, its people, units and the role's permissions |
| `src/demo/` | The stand-in backend for sample mode |
| `src/lib/later.ts` | The pages the backend does not cover yet |
| `src/lib/actions.ts`, `src/context/SampleContext.tsx` | How those pages work on the sample companies |
| `src/data/seed*.ts` | The sample companies |
| `src/styles/` | Workspace styles |

Money is stored as whole kobo (or cents), never as decimals.

## Built with

React 18, TypeScript, Vite, React Router, Framer Motion and Lucide icons.
