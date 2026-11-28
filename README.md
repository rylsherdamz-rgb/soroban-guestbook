# Soroban Guestbook

A simple fullstack dApp for **Soroban Studio**: connect your Stellar wallet, sign the
guestbook with a short message, and see the latest entries, all on-chain on testnet.

```
soroban-guestbook/
├── Cargo.toml                    # Rust workspace (soroban-sdk 22)
├── contracts/guestbook/
│   ├── Cargo.toml
│   └── src/lib.rs                # contract + 4 unit tests
└── frontend/                     # Vite + React + TypeScript
    ├── .env.example
    └── src/
        ├── App.tsx               # UI: connect wallet, compose, list
        ├── sorobanClient.ts      # read (simulate) / write (sign + submit)
        └── wallet.ts             # Freighter + Studio preview wallet bridge
```

## Contract

| Function | Signs? | What it does |
| --- | --- | --- |
| `sign(author: Address, message: String) -> u32` | Yes, `author.require_auth()` | Stores a message (1–140 bytes) and returns its id |
| `count() -> u32` | No | Total entries |
| `latest(limit: u32) -> Vec<Entry>` | No | Newest first, at most 20 |

Errors: `#1 EmptyMessage`, `#2 MessageTooLong`. Each `sign` emits a `("signed", author)` event.

## Run it in Soroban Studio

1. **Get the files in.** Push this folder to a public GitHub repo and clone it from the
   GitHub panel, or create the files in the Explorer.
2. **Freighter:** install the extension, switch it to **Testnet**, and fund the account
   with Friendbot.
3. **Deploy panel (rocket):** select `contracts/guestbook`, then **Build Contract** →
   connect Freighter → **Deploy**.
4. **Fullstack panel:** click **Save to .env** on the "Contract deployed" banner. That
   writes `VITE_CONTRACT_ID` and `VITE_NETWORK` to `frontend/.env`.
5. Click **Run in IDE**. The Preview picks up the wallet you connected in the Deploy panel.
   Type a message and click **Sign guestbook**.

Reads work before you connect a wallet, because they simulate the call from a throwaway
account. Signing needs a connected, funded wallet.

## Run locally

For the full Stellar CLI workflow (build, deploy, invoke, and deploying the frontend to Vercel), see [DEPLOY.md](DEPLOY.md).

```bash
cargo test                       # contract tests
cd frontend && cp .env.example .env   # paste your C… contract ID
npm install && npm run dev
```

> If `cargo test` fails to compile `soroban-env-host` because of `ed25519-dalek 3.x`, pin it:
> `cargo update -p ed25519-dalek@3.0.0 --precise 2.1.1`
