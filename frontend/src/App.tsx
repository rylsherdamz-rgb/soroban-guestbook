import { useCallback, useEffect, useState } from "react";
import { signTransaction } from "@stellar/freighter-api";
import { arg, contractId, networkLabel, read, write } from "./sorobanClient";
import { useWallet } from "./wallet";

type Entry = { id: number; author: string; message: string; ledger: number };

const MAX_LEN = 140;
const short = (s: string) => (s.length > 14 ? `${s.slice(0, 6)}…${s.slice(-4)}` : s);
const byteLen = (s: string) => new TextEncoder().encode(s).length;

const App = () => {
  const { address, detecting, connect } = useWallet();
  const [entries, setEntries] = useState<Entry[]>([]);
  const [total, setTotal] = useState(0);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!contractId) return;
    try {
      const [count, page] = await Promise.all([
        read<number>("count"),
        read<Array<Record<string, unknown>>>("latest", arg.u32(10)),
      ]);
      setTotal(Number(count));
      setEntries(
        (page ?? []).map((e) => ({
          id: Number(e.id),
          author: String(e.author),
          message: String(e.message),
          ledger: Number(e.ledger),
        })),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const onConnect = async () => {
    setError(null);
    try {
      await connect();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const onSign = async () => {
    if (!address) return;
    const message = draft.trim();
    setError(null);
    setNotice(null);
    setBusy("Waiting for wallet signature");
    try {
      const id = await write<number>(address, signTransaction, "sign", arg.address(address), arg.string(message));
      setDraft("");
      setNotice(`Signed! Entry #${Number(id) + 1} is on-chain.`);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  const len = byteLen(draft.trim());
  const canSign = !!address && len > 0 && len <= MAX_LEN && !busy;

  return (
    <div className="page">
      <header className="header">
        <div className="brand">
          <span className="logo">✎</span>
          <span>Soroban Guestbook</span>
        </div>
        <div className="header-actions">
          <span className="network-pill">{networkLabel}</span>
          {address ? (
            <span className="wallet-pill" title={address}>
              <span className="dot" /> {short(address)}
            </span>
          ) : detecting ? (
            <span className="wallet-pill wallet-pill-detecting">Detecting wallet…</span>
          ) : (
            <button className="btn btn-primary" onClick={onConnect}>
              Connect Wallet
            </button>
          )}
        </div>
      </header>

      <main className="main">
        {!contractId ? (
          <div className="empty-card">
            <div className="empty-title">Deploy the guestbook contract</div>
            <div className="empty-sub">
              In the Deploy panel, select contracts/guestbook, build and deploy, save the ID to .env, then
              click Rebuild in Preview.
            </div>
          </div>
        ) : (
          <>
            <section className="count-card">
              <div className="count-label">Signatures</div>
              <div className="count-value">{total.toLocaleString()}</div>
              <div className="count-id" title={contractId}>
                <code>{short(contractId)}</code>
              </div>
            </section>

            <section className="composer">
              <textarea
                className="composer-input"
                placeholder={address ? "Leave a message for the chain…" : "Connect your wallet to sign"}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                disabled={!address || !!busy}
                rows={3}
              />
              <div className="composer-row">
                <span className={`counter ${len > MAX_LEN ? "counter-over" : ""}`}>
                  {len}/{MAX_LEN}
                </span>
                <button className="btn btn-primary" onClick={onSign} disabled={!canSign}>
                  Sign guestbook
                </button>
              </div>
            </section>

            {busy && (
              <div className="status status-loading">
                <span className="spinner" /> {busy}…
              </div>
            )}
            {notice && <div className="status status-ok">{notice}</div>}
            {error && <div className="status status-error">{error}</div>}

            <section className="entries">
              <div className="entries-head">
                <span>Latest</span>
                <button className="btn btn-ghost" onClick={load}>
                  Refresh
                </button>
              </div>
              {entries.length === 0 ? (
                <p className="hint">No signatures yet. Be the first.</p>
              ) : (
                entries.map((e) => (
                  <article key={e.id} className={`entry ${e.author === address ? "entry-mine" : ""}`}>
                    <p className="entry-msg">{e.message}</p>
                    <div className="entry-meta">
                      <code title={e.author}>{short(e.author)}</code>
                      <span>#{e.id + 1} · ledger {e.ledger.toLocaleString()}</span>
                    </div>
                  </article>
                ))
              )}
            </section>
          </>
        )}
      </main>

      <footer className="footer">Built in Soroban Studio · Stellar {networkLabel.toLowerCase()}</footer>
    </div>
  );
};

export default App;
