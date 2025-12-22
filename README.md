# VoteKey

VoteKey is a fully homomorphic encrypted voting dApp. It lets anyone create a poll (2–4 options, start/end time), cast encrypted votes, keep tallies hidden until the deadline, decrypt results publicly after finalization, and publish verified clear results on-chain using Zama KMS proofs.

## Project summary

Voting systems often force a tradeoff between transparency and privacy. VoteKey removes that tradeoff by using fully homomorphic encryption (FHE): votes are encrypted client-side, tallies are computed on encrypted data, and no one can learn intermediate results until the poll ends. After the end time, anyone can finalize the poll, trigger public decryption, and then anchor the verified outcome on-chain.

## Problems solved

- Protects voter privacy without relying on a trusted tallying party.
- Prevents early-result influence by keeping tallies encrypted until the poll ends.
- Keeps the entire lifecycle verifiable on-chain, including public decryption proofs.
- Enables community-owned finalization (anyone can finalize after end time).
- Provides a clear on-chain record of the final, verified results.

## Core features

- Create polls with a name, 2–4 options, and start/end times.
- Cast votes using client-side FHE encryption.
- Tally votes on encrypted data while the poll is live.
- Finalize any ended poll to enable public decryption.
- Verify Zama KMS proofs on-chain and publish clear results.
- Read views use viem, write interactions use ethers.

## Advantages

- Privacy-first: no plaintext votes or interim results are exposed.
- Trust-minimized: decryption is publicly verifiable with on-chain proofs.
- Transparent lifecycle: all actions are recorded and auditable on-chain.
- Permissionless finalization: no centralized operator needed to close polls.
- Consistent UX: same UI flow for creators and voters, with deterministic states.
- Extensible: supports new poll types and verification logic without changing the core flow.

## Poll lifecycle

1. Create poll with metadata (name, options, start/end times).
2. Poll becomes active at the start time.
3. Voters encrypt their choice and submit the encrypted vote on-chain.
4. Encrypted tally updates on-chain without revealing counts.
5. After end time, anyone can finalize the poll.
6. Finalization makes the encrypted tally publicly decryptable.
7. Decryption results are verified on-chain via Zama KMS proofs.
8. Verified results are published on-chain as clear counts.

## Architecture at a glance

- Smart contracts manage poll state, encrypted tallies, and proof verification.
- Zama relayer handles encryption and decryption flows for the frontend.
- Hardhat scripts deploy and export ABI artifacts.
- React + Vite frontend guides users through the full lifecycle.

## Tech stack

- Smart contracts: Hardhat + TypeScript
- Privacy: Zama FHEVM + KMS proofs
- Frontend: React + Vite
- Web3: viem (reads) + ethers (writes)
- Tooling: hardhat-deploy, npm

## Repository structure

- `contracts/` – Solidity contracts, including `VoteKey.sol`
- `deploy/` – deployment scripts (Hardhat deploy)
- `tasks/` – Hardhat tasks for manual interactions
- `test/` – automated tests (including FHEVM mock)
- `deployments/` – generated ABI artifacts and network deployments
- `app/` – React + Vite frontend

## Setup

Install dependencies:

```bash
npm install
```

Run the test suite (uses the FHEVM mock):

```bash
npm run test
```

Local deployment with export (writes `deployments/hardhat.json` and `deployments/hardhat/VoteKey.json`):

```bash
npx hardhat deploy --network hardhat --reset --export deployments/hardhat.json
```

Sepolia deployment (requires `.env` with `PRIVATE_KEY` and `INFURA_API_KEY`; do not use a mnemonic):

```bash
npx hardhat deploy --network sepolia
```

## Frontend integration notes

- Reads use viem; writes use ethers.
- ABI must be copied from `deployments/sepolia/VoteKey.json`.
- Update the deployed Sepolia address in `app/src/config/contracts.ts`.
- Encryption and decryption flows are handled via `@zama-fhe/relayer-sdk`.
- The frontend does not use localhost networks or localstorage.
- Frontend configuration is explicit in code; no frontend environment variables.

## Security and privacy model

- Votes are encrypted on the client, and only encrypted values are stored on-chain.
- Tallies remain encrypted until the poll ends, preventing early-result influence.
- Public decryption is enabled only after finalization.
- Decryption results are verified on-chain using Zama KMS proofs before publication.

## Limitations and assumptions

- FHE operations are more expensive than plaintext operations.
- Decryption requires the Zama relayer and KMS proof flow.
- Poll option count is limited to 2–4 by design.
- On-chain verification assumes valid Zama proof generation.

## Future roadmap

- Multi-round and ranked-choice polls.
- Delegated voting and weighted voting models.
- Optional anti-sybil integrations while preserving privacy.
- UX improvements for low-bandwidth and mobile environments.
- Dashboarding for analytics once results are public.
- Formal verification for critical contract components.
- Gas and proof optimization for larger polls.

## Quick reference

- Contract entry: `contracts/VoteKey.sol`
- Deploy script: `deploy/deploy.ts`
- Tasks: `tasks/VoteKey.ts`
- Frontend: `app/`
