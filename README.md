# Anti-Money-Laundering-Detection-System-using-Blockchain

# 🛡️ AML Guardian — Blockchain-Powered Anti-Money Laundering Detection System

A full-stack compliance platform that combines **real-time transaction monitoring**, **KYC verification**, and **blockchain-backed audit trails** to detect and prevent money laundering activities. Built with a modern data engineering pipeline for automated risk analysis and anomaly detection.

## ✨ Key Features

- **Real-Time Transaction Monitoring** — Live tracking with instant risk scoring and automated flagging of suspicious activity
- **KYC Verification** — Multi-step identity verification with on-chain hash storage for tamper-proof records
- **Smart Contract Integration** — Solidity-based AML registry on Ethereum with role-based access control (RBAC) and reentrancy protection
- **Data Engineering Pipeline** — Scheduled ETL aggregation jobs computing hourly/daily transaction summaries and risk snapshots
- **Stream Processing & Anomaly Detection** — Real-time detection of velocity spikes, statistical amount deviations, round-amount patterns, and fan-out behavior
- **Analytics Dashboard** — BI visualizations for transaction volume trends, risk distribution heatmaps, anomaly timelines, and category breakdowns
- **Role-Based Dashboards** — Tailored views for Customers, Compliance Officers, and Admins

## 🛠️ Tech Stack

| Layer | Technology |
|-------|-----------|
| **Frontend** | Next.js 16, React 19, TypeScript, Tailwind CSS, Framer Motion, Recharts |
| **Backend** | Fastify, Prisma ORM, Node.js |
| **Database** | Supabase (PostgreSQL + Realtime subscriptions) |
| **Blockchain** | Solidity, Foundry, OpenZeppelin, Wagmi/Viem, RainbowKit |
| **Data Engineering** | Custom ETL pipeline, anomaly detection engine, analytics warehouse tables |

## 📁 Project Structure

```
AML/
├── packages/
│   ├── frontend/          # Next.js 16 web application
│   │   ├── app/           # Pages (dashboard, register, transactions, analytics, admin, alerts, settings)
│   │   ├── components/    # Reusable UI components (Sidebar, DashboardLayout, Toast, etc.)
│   │   └── lib/           # Supabase client, Wagmi config, API helpers
│   │
│   ├── backend/           # Fastify API server
│   │   ├── src/routes/    # REST endpoints (customers, transactions, compliance, ETL)
│   │   ├── src/etl/       # Data engineering pipeline (aggregator, transformers, anomaly detector)
│   │   └── prisma/        # Database schema & migrations
│   │
│   └── contracts/         # Solidity smart contracts (Foundry)
│       ├── src/           # AMLRegistry.sol — on-chain compliance registry
│       └── test/          # Contract test suite
```

## 🚀 Getting Started

### Prerequisites

- Node.js 18+
- pnpm
- A [Supabase](https://supabase.com) project
- An [Alchemy](https://alchemy.com) API key (for Ethereum RPC)
- A [WalletConnect](https://cloud.walletconnect.com) project ID

### Environment Variables

Create a `.env.local` file in `packages/frontend/`:

```env
NEXT_PUBLIC_SUPABASE_URL=your_supabase_url
NEXT_PUBLIC_SUPABASE_ANON_KEY=your_supabase_anon_key
NEXT_PUBLIC_ALCHEMY_KEY=your_alchemy_key
NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID=your_walletconnect_project_id
```

Create a `.env` file in `packages/backend/`:

```env
DATABASE_URL=your_supabase_database_url
JWT_SECRET=your_jwt_secret
FRONTEND_URL=http://localhost:3000
```

### Installation

```bash
pnpm install
```

### Running the Frontend

```bash
cd packages/frontend
pnpm dev
```

### Running the Backend

```bash
cd packages/backend
npx prisma generate
npx prisma migrate dev
pnpm dev
```

### Deploying Smart Contracts

```bash
cd packages/contracts
forge build
forge test
forge script script/Deploy.s.sol --broadcast
```

## 🔒 Security Protocols

- **JWT Authentication** — Stateless API authorization via `@fastify/jwt`
- **CORS** — Cross-origin request control via `@fastify/cors`
- **Blockchain RBAC** — OpenZeppelin `AccessControl` with Verifier, Compliance, and Admin roles
- **Reentrancy Protection** — OpenZeppelin `ReentrancyGuard` on transaction recording
- **KYC Hashing** — Sensitive PII stored as `keccak256` hashes on-chain
- **TLS Encryption** — All cloud APIs (Supabase, Alchemy) enforce HTTPS

## 📊 Data Engineering Pipeline

```
Ingestion → Stream Processing → ETL Aggregation → Analytics Warehouse
   │              │                    │                    │
   ▼              ▼                    ▼                    ▼
Transactions   Anomaly Detection   Hourly/Daily        BI Dashboard
via API        (velocity, σ-dev,   Summaries &         (Recharts
               round-amt, fan-out) Risk Snapshots      visualizations)
```

## 📄 License

MIT


<img width="1710" height="1112" alt="Screenshot 2026-03-16 at 8 10 41 PM" src="https://github.com/user-attachments/assets/ba4ded62-e7d5-437e-913c-f4b3a6cbf70e" />

<img width="1710" height="1112" alt="Screenshot 2026-03-16 at 8 11 00 PM" src="https://github.com/user-attachments/assets/274e99d0-013d-420c-99af-4969310d1b83" />

<img width="1710" height="1112" alt="Screenshot 2026-03-16 at 8 11 32 PM" src="https://github.com/user-attachments/assets/776d9534-97ec-496b-92ab-1c7f2602b7ee" />
