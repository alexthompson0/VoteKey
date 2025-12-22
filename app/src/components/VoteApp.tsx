import { useCallback, useEffect, useState } from 'react';
import { Contract, ethers } from 'ethers';
import { useAccount, usePublicClient } from 'wagmi';
import { ConnectButton } from '@rainbow-me/rainbowkit';

import { CONTRACT_ABI, CONTRACT_ADDRESS } from '../config/contracts';
import { useEthersSigner } from '../hooks/useEthersSigner';
import { useZamaInstance } from '../hooks/useZamaInstance';
import { CreatePollForm } from './CreatePollForm';
import type { NewPollPayload } from './CreatePollForm';
import { Header } from './Header';
import { PollCard } from './PollCard';
import type { PollDecryption } from './PollCard';
import '../styles/VoteApp.css';

export type PollData = {
  id: number;
  title: string;
  description: string;
  options: string[];
  startTime: number;
  endTime: number;
  ended: boolean;
  resultsPublished: boolean;
  publishedCounts: number[];
  hasVoted: boolean;
};

export function VoteApp() {
  const { address, isConnected } = useAccount();
  const signer = useEthersSigner();
  const { instance, isLoading: zamaLoading, error: zamaError } = useZamaInstance();
  const publicClient = usePublicClient();

  const [polls, setPolls] = useState<PollData[]>([]);
  const [loading, setLoading] = useState(false);
  const [alert, setAlert] = useState<string | null>(null);
  const [actionKey, setActionKey] = useState<string | null>(null);
  const [decryptionCache, setDecryptionCache] = useState<Record<number, PollDecryption>>({});

  const contractForWrite = useCallback(async () => {
    const resolvedSigner = await signer;
    if (!resolvedSigner) {
      throw new Error('Connect your wallet to continue.');
    }
    return new Contract(CONTRACT_ADDRESS, CONTRACT_ABI, resolvedSigner);
  }, [signer]);

  const refreshPolls = useCallback(async () => {
    if (!publicClient) return;
    setLoading(true);
    try {
      const count = (await publicClient.readContract({
        address: CONTRACT_ADDRESS,
        abi: CONTRACT_ABI,
        functionName: 'getPollCount',
      })) as bigint;

      const list = await Promise.all(
        Array.from({ length: Number(count) }, async (_v, idx) => {
          const pollId = idx;
          const raw = (await publicClient.readContract({
            address: CONTRACT_ADDRESS,
            abi: CONTRACT_ABI,
            functionName: 'getPoll',
            args: [BigInt(pollId)],
          })) as any;

          const publishedCounts = (await publicClient.readContract({
            address: CONTRACT_ADDRESS,
            abi: CONTRACT_ABI,
            functionName: 'getPublishedCounts',
            args: [BigInt(pollId)],
          })) as bigint[];

          const hasVoted =
            isConnected && address
              ? ((await publicClient.readContract({
                  address: CONTRACT_ADDRESS,
                  abi: CONTRACT_ABI,
                  functionName: 'hasVoted',
                  args: [BigInt(pollId), address],
                })) as boolean)
              : false;

          return {
            id: pollId,
            title: raw[0] as string,
            description: raw[1] as string,
            options: raw[2] as string[],
            startTime: Number(raw[3]),
            endTime: Number(raw[4]),
            ended: raw[5] as boolean,
            resultsPublished: raw[6] as boolean,
            publishedCounts: (publishedCounts || []).map((v) => Number(v)),
            hasVoted,
          } as PollData;
        }),
      );

      setPolls(list.reverse());
    } catch (err) {
      console.error(err);
      setAlert(err instanceof Error ? err.message : 'Unable to load polls');
    } finally {
      setLoading(false);
    }
  }, [address, isConnected, publicClient]);

  useEffect(() => {
    refreshPolls();
  }, [refreshPolls]);

  const handleCreate = useCallback(
    async (payload: NewPollPayload) => {
      setActionKey('create');
      setAlert(null);
      try {
        const contract = await contractForWrite();
        const tx = await contract.createPoll(
          payload.title.trim(),
          payload.description.trim(),
          payload.options,
          payload.startTime,
          payload.endTime,
        );
        await tx.wait();
        setAlert('Poll created successfully.');
        refreshPolls();
      } catch (err) {
        console.error(err);
        setAlert(err instanceof Error ? err.message : 'Failed to create poll');
      } finally {
        setActionKey(null);
      }
    },
    [contractForWrite, refreshPolls],
  );

  const decryptResults = useCallback(
    async (pollId: number) => {
      if (!instance) {
        throw new Error('Encryption service is still loading.');
      }
      if (!publicClient) {
        throw new Error('Public client is not ready.');
      }

      const handles = (await publicClient.readContract({
        address: CONTRACT_ADDRESS,
        abi: CONTRACT_ABI,
        functionName: 'getResultHandles',
        args: [BigInt(pollId)],
      })) as string[];

      const handlesHex = handles.map((h) => ethers.hexlify(h));
      const decrypted = await instance.publicDecrypt(handlesHex);

      const counts = handlesHex.map((h) => {
        const value = decrypted.clearValues[h] ?? decrypted.clearValues[h.toLowerCase()];
        if (value === undefined) {
          throw new Error('Missing decrypted value for one of the options.');
        }
        return Number(value);
      });

      const preview: PollDecryption = {
        counts,
        abiEncodedClearValues: decrypted.abiEncodedClearValues,
        decryptionProof: decrypted.decryptionProof,
        timestamp: Date.now(),
      };

      setDecryptionCache((prev) => ({ ...prev, [pollId]: preview }));
      return preview;
    },
    [instance, publicClient],
  );

  const handleVote = useCallback(
    async (pollId: number, optionIndex: number) => {
      if (!address) {
        setAlert('Connect your wallet before voting.');
        return;
      }
      if (!instance) {
        setAlert('Encryption service is still loading.');
        return;
      }

      setActionKey(`vote-${pollId}`);
      setAlert(null);
      try {
        const encryptedInput = await instance
          .createEncryptedInput(CONTRACT_ADDRESS, address)
          .add32(optionIndex)
          .encrypt();

        const contract = await contractForWrite();
        const tx = await contract.castVote(
          pollId,
          ethers.hexlify(encryptedInput.handles[0]),
          ethers.hexlify(encryptedInput.inputProof),
        );
        await tx.wait();
        setAlert('Vote submitted.');
        refreshPolls();
      } catch (err) {
        console.error(err);
        setAlert(err instanceof Error ? err.message : 'Failed to cast vote');
      } finally {
        setActionKey(null);
      }
    },
    [address, contractForWrite, instance, refreshPolls],
  );

  const handleFinalize = useCallback(
    async (pollId: number) => {
      setActionKey(`finalize-${pollId}`);
      setAlert(null);
      try {
        const contract = await contractForWrite();
        const tx = await contract.finalizePoll(pollId);
        await tx.wait();
        setAlert('Poll finalized. Results can now be decrypted.');
        refreshPolls();
      } catch (err) {
        console.error(err);
        setAlert(err instanceof Error ? err.message : 'Failed to finalize poll');
      } finally {
        setActionKey(null);
      }
    },
    [contractForWrite, refreshPolls],
  );

  const handlePublish = useCallback(
    async (pollId: number) => {
      setActionKey(`publish-${pollId}`);
      setAlert(null);
      try {
        const existing = decryptionCache[pollId] ?? (await decryptResults(pollId));
        const contract = await contractForWrite();
        const tx = await contract.publishResults(
          pollId,
          existing.abiEncodedClearValues,
          existing.decryptionProof,
        );
        await tx.wait();
        setAlert('Results published on-chain.');
        refreshPolls();
      } catch (err) {
        console.error(err);
        setAlert(err instanceof Error ? err.message : 'Failed to publish results');
      } finally {
        setActionKey(null);
      }
    },
    [contractForWrite, decryptResults, decryptionCache, refreshPolls],
  );

  const now = Math.floor(Date.now() / 1000);

  return (
    <div className="vote-layout">
      <Header />
      <main className="vote-main">
        <section className="hero">
          <div>
            <p className="eyebrow">Encrypted Voting • zk verified</p>
            <h2>Spin up a poll, keep votes private, and publish verified tallies after the deadline.</h2>
            <p className="lede">
              Create multi-option votes (2-4 choices), keep ballots encrypted until closing time, and anchor
              decrypted results on-chain with KMS proof verification.
            </p>
            <div className="hero-actions">
              <ConnectButton />
              {zamaLoading && <span className="pill">Preparing encryption</span>}
              {zamaError && <span className="pill warning">{zamaError}</span>}
            </div>
          </div>
          <div className="hero-card">
            <CreatePollForm onCreate={handleCreate} disabled={!isConnected || actionKey === 'create'} />
          </div>
        </section>

        {alert && <div className="alert">{alert}</div>}

        <section className="polls-section">
          <div className="section-header">
            <div>
              <p className="eyebrow">Polls</p>
              <h3>Live and completed polls</h3>
              <p className="muted">VoteKey uses viem for reads and ethers for writes. No mock data.</p>
            </div>
            <button className="ghost" onClick={refreshPolls} disabled={loading}>
              Refresh
            </button>
          </div>

          {loading ? (
            <div className="empty-state">Loading polls...</div>
          ) : polls.length === 0 ? (
            <div className="empty-state">No polls yet. Create the first one.</div>
          ) : (
            <div className="poll-grid">
              {polls.map((poll) => (
                <PollCard
                  key={poll.id}
                  poll={poll}
                  now={now}
                  decryption={decryptionCache[poll.id]}
                  actionKey={actionKey}
                  onVote={handleVote}
                  onFinalize={handleFinalize}
                  onDecrypt={decryptResults}
                  onPublish={handlePublish}
                  isConnected={isConnected}
                />
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
