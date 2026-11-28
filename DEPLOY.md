# Compile, run and deploy with the Stellar CLI

This guide uses the command line instead of Soroban Studio. Tested with `stellar` CLI 28.0.0.

## Current testnet deployment

| | |
| --- | --- |
| Frontend | https://frontend-teal-psi-33.vercel.app |
| Contract ID | `CADNGDMOQAGIMJFUXTPMHYR7GYNQIYR36XPEHMM4LA2PMJ6N5OSTEIMN` |
| Explorer | https://lab.stellar.org/r/testnet/contract/CADNGDMOQAGIMJFUXTPMHYR7GYNQIYR36XPEHMM4LA2PMJ6N5OSTEIMN |

## 1. One-time setup

```bash
rustup target add wasm32v1-none
stellar keys generate deployer --network testnet --fund   # skip if the key already exists
stellar keys fund deployer --network testnet              # refill test XLM from Friendbot
```

## 2. Test and compile

Run from the repo root:

```bash
cargo test                 # 4 unit tests
stellar contract build     # → target/wasm32v1-none/release/guestbook.wasm
```

## 3. Deploy the contract to testnet

```bash
stellar contract deploy \
  --wasm target/wasm32v1-none/release/guestbook.wasm \
  --source-account deployer \
  --network testnet \
  --alias guestbook
```

This prints the new `C…` contract ID. With `--alias guestbook` you can write `--id guestbook`
in later commands instead of the full ID.

## 4. Invoke the contract

```bash
# Write (signed transaction)
stellar contract invoke --id guestbook --source-account deployer --network testnet \
  -- sign --author deployer --message "gm"

# Read only (simulated, no fee)
stellar contract invoke --id guestbook --source-account deployer --network testnet --send=no -- count
stellar contract invoke --id guestbook --source-account deployer --network testnet --send=no -- latest --limit 5

# Show a function's arguments
stellar contract invoke --id guestbook --network testnet -- sign --help
```

## 5. Run the frontend locally

```bash
cd frontend
cp .env.example .env       # then set VITE_CONTRACT_ID=<your C… id>
npm install
npm run dev                # http://localhost:5173
```

To sign entries from the site, use the Freighter extension set to Testnet with a funded account.

## 6. Deploy the frontend to Vercel

`frontend/vercel.json` sets the framework to Vite. Without it, Vercel may try to build the app as
Next.js. Vite reads `VITE_*` variables at build time, so pass them as build env:

```bash
cd frontend
vercel deploy --prod --yes \
  --build-env VITE_CONTRACT_ID=<your C… id> \
  --build-env VITE_NETWORK=TESTNET
```

Each `stellar contract deploy` creates a new contract ID with an empty guestbook. Redeploy the
frontend with the new ID each time, or it will keep pointing at the old contract.
