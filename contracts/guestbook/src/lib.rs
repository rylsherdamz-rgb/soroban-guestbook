#![no_std]

//! Guestbook — a tiny Soroban contract.
//!
//! Anyone with a Stellar wallet can `sign` the guestbook with a short message.
//! The wallet must authorize the call (`require_auth`), so nobody can post
//! under someone else's address. Reads (`count`, `latest`) are free.

use soroban_sdk::{
    contract, contracterror, contractimpl, contracttype, symbol_short, Address, Env, String, Vec,
};

/// Longest message allowed, in bytes.
pub const MAX_MESSAGE_LEN: u32 = 140;
/// Most entries `latest` will return in one call.
pub const MAX_PAGE: u32 = 20;

const TTL_THRESHOLD: u32 = 17_280; // ~1 day of ledgers
const TTL_EXTEND_TO: u32 = 518_400; // ~30 days of ledgers

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Entry {
    pub id: u32,
    pub author: Address,
    pub message: String,
    pub ledger: u32,
}

#[contracttype]
#[derive(Clone)]
enum DataKey {
    Count,
    Entry(u32),
}

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum Error {
    EmptyMessage = 1,
    MessageTooLong = 2,
}

#[contract]
pub struct Guestbook;

#[contractimpl]
impl Guestbook {
    /// Sign the guestbook. The `author` wallet must approve the transaction.
    /// Returns the new entry's id.
    pub fn sign(env: Env, author: Address, message: String) -> Result<u32, Error> {
        author.require_auth();

        let len = message.len();
        if len == 0 {
            return Err(Error::EmptyMessage);
        }
        if len > MAX_MESSAGE_LEN {
            return Err(Error::MessageTooLong);
        }

        let id = Self::count(env.clone());
        let entry = Entry {
            id,
            author: author.clone(),
            message,
            ledger: env.ledger().sequence(),
        };

        let key = DataKey::Entry(id);
        env.storage().persistent().set(&key, &entry);
        env.storage()
            .persistent()
            .extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND_TO);

        env.storage().instance().set(&DataKey::Count, &(id + 1));
        env.storage()
            .instance()
            .extend_ttl(TTL_THRESHOLD, TTL_EXTEND_TO);

        env.events().publish((symbol_short!("signed"), author), id);
        Ok(id)
    }

    /// Total number of entries ever written.
    pub fn count(env: Env) -> u32 {
        env.storage().instance().get(&DataKey::Count).unwrap_or(0)
    }

    /// The newest entries first, up to `limit` (capped at 20).
    pub fn latest(env: Env, limit: u32) -> Vec<Entry> {
        let total = Self::count(env.clone());
        let take = limit.min(MAX_PAGE).min(total);
        let mut out = Vec::new(&env);
        for i in 0..take {
            let key = DataKey::Entry(total - 1 - i);
            if let Some(entry) = env.storage().persistent().get::<_, Entry>(&key) {
                out.push_back(entry);
            }
        }
        out
    }
}

#[cfg(test)]
mod test {
    use super::*;
    use soroban_sdk::testutils::Address as _;

    fn setup() -> (Env, GuestbookClient<'static>) {
        let env = Env::default();
        env.mock_all_auths();
        let id = env.register(Guestbook, ());
        let client = GuestbookClient::new(&env, &id);
        (env, client)
    }

    #[test]
    fn sign_and_read_newest_first() {
        let (env, client) = setup();
        let alice = Address::generate(&env);
        let bob = Address::generate(&env);

        assert_eq!(client.count(), 0);
        assert_eq!(client.sign(&alice, &String::from_str(&env, "gm")), 0);
        assert_eq!(client.sign(&bob, &String::from_str(&env, "hello stellar")), 1);
        assert_eq!(client.count(), 2);

        let page = client.latest(&10);
        assert_eq!(page.len(), 2);
        assert_eq!(page.get(0).unwrap().author, bob);
        assert_eq!(page.get(1).unwrap().message, String::from_str(&env, "gm"));
    }

    #[test]
    fn sign_requires_author_auth() {
        let (env, client) = setup();
        let alice = Address::generate(&env);
        client.sign(&alice, &String::from_str(&env, "hi"));
        let auths = env.auths();
        assert_eq!(auths.len(), 1);
        assert_eq!(auths[0].0, alice);
    }

    #[test]
    fn rejects_empty_and_long_messages() {
        let (env, client) = setup();
        let alice = Address::generate(&env);
        assert_eq!(
            client.try_sign(&alice, &String::from_str(&env, "")),
            Err(Ok(Error::EmptyMessage))
        );
        let long = [b'a'; 141];
        let long = String::from_bytes(&env, &long);
        assert_eq!(client.try_sign(&alice, &long), Err(Ok(Error::MessageTooLong)));
    }

    #[test]
    fn latest_is_capped() {
        let (env, client) = setup();
        let alice = Address::generate(&env);
        for _ in 0..25 {
            client.sign(&alice, &String::from_str(&env, "x"));
        }
        assert_eq!(client.latest(&100).len(), 20);
        assert_eq!(client.latest(&3).get(0).unwrap().id, 24);
    }
}
