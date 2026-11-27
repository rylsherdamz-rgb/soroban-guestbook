/**
 * Minimal Stellar SDK wrapper for the Guestbook contract.
 *
 * - `read()` simulates a call. It uses a throwaway source account, so it
 *   works before a wallet is connected.
 * - `write()` prepares a real transaction, asks the wallet to sign it,
 *   submits it, and waits for confirmation.
 */
import {
  Account,
  Address,
  BASE_FEE,
  Contract,
  Keypair,
  Networks,
  TransactionBuilder,
  nativeToScVal,
  rpc,
  scValToNative,
  xdr,
} from "@stellar/stellar-sdk";

const NETWORK = (import.meta.env.VITE_NETWORK ?? "TESTNET").toString().toUpperCase();
const CONTRACT_ID = (import.meta.env.VITE_CONTRACT_ID ?? "").toString().trim();

const NETWORKS = {
  TESTNET: { rpcUrl: "https://soroban-testnet.stellar.org", passphrase: Networks.TESTNET },
  MAINNET: { rpcUrl: "https://soroban.stellar.org", passphrase: Networks.PUBLIC },
} as const;
type NetworkKey = keyof typeof NETWORKS;

export const networkLabel: NetworkKey = NETWORK in NETWORKS ? (NETWORK as NetworkKey) : "TESTNET";
const config = NETWORKS[networkLabel];
export const networkPassphrase = config.passphrase;
export const contractId = CONTRACT_ID;
export const server = new rpc.Server(config.rpcUrl);

/** Helpers to turn JS values into contract arguments. */
export const arg = {
  address: (a: string) => new Address(a).toScVal(),
  string: (s: string) => nativeToScVal(s, { type: "string" }),
  u32: (n: number) => nativeToScVal(n, { type: "u32" }),
};

const contract = () => {
  if (!CONTRACT_ID) throw new Error("VITE_CONTRACT_ID is not set — deploy contracts/guestbook first.");
  if (!CONTRACT_ID.startsWith("C")) throw new Error("VITE_CONTRACT_ID must be a contract ID (starts with C).");
  return new Contract(CONTRACT_ID);
};

// Contract error codes from lib.rs → friendly text.
const CONTRACT_ERRORS: Record<number, string> = {
  1: "Message can't be empty.",
  2: "Message is too long (140 bytes max).",
};
const explain = (raw: string) => {
  const m = raw.match(/Error\(Contract, #(\d+)\)/);
  return m && CONTRACT_ERRORS[+m[1]] ? CONTRACT_ERRORS[+m[1]] : raw;
};

const buildTx = (source: Account, method: string, args: xdr.ScVal[]) =>
  new TransactionBuilder(source, { fee: BASE_FEE, networkPassphrase })
    .addOperation(contract().call(method, ...args))
    .setTimeout(60)
    .build();

export async function read<T>(method: string, ...args: xdr.ScVal[]): Promise<T> {
  const throwaway = new Account(Keypair.random().publicKey(), "0");
  const sim = await server.simulateTransaction(buildTx(throwaway, method, args));
  if (rpc.Api.isSimulationError(sim)) throw new Error(explain(sim.error));
  const retval = sim.result?.retval;
  return (retval ? scValToNative(retval) : undefined) as T;
}

type Signer = (
  txXdr: string,
  opts: { networkPassphrase: string; address: string },
) => Promise<string | { signedTxXdr?: string; error?: unknown }>;

export async function write<T>(
  source: string,
  sign: Signer,
  method: string,
  ...args: xdr.ScVal[]
): Promise<T> {
  let account: Account;
  try {
    account = await server.getAccount(source);
  } catch {
    throw new Error(`Wallet account not found on ${networkLabel}. Fund it with Friendbot first.`);
  }

  let prepared;
  try {
    prepared = await server.prepareTransaction(buildTx(account, method, args));
  } catch (e) {
    throw new Error(explain(e instanceof Error ? e.message : String(e)));
  }

  const signed = await sign(prepared.toXDR(), { networkPassphrase, address: source });
  if (typeof signed === "object" && signed?.error) throw new Error("Signing was cancelled or failed.");
  const signedXdr = typeof signed === "string" ? signed : signed?.signedTxXdr ?? "";
  if (!signedXdr) throw new Error("Wallet returned no signed transaction.");

  const sent = await server.sendTransaction(TransactionBuilder.fromXDR(signedXdr, networkPassphrase));
  if (sent.status === "ERROR") throw new Error("Network rejected the transaction.");

  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    const res = await server.getTransaction(sent.hash);
    if (res.status === "SUCCESS") {
      return (res.returnValue ? scValToNative(res.returnValue) : undefined) as T;
    }
    if (res.status === "FAILED") throw new Error("Transaction failed on-chain.");
    await new Promise((r) => setTimeout(r, 1500));
  }
  throw new Error("Timed out waiting for confirmation.");
}
