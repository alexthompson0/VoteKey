import { useMemo, useState } from 'react';
import '../styles/PollCard.css';
import type { PollData } from './VoteApp';

export type PollDecryption = {
  counts: number[];
  abiEncodedClearValues: string;
  decryptionProof: string;
  timestamp: number;
};

type Props = {
  poll: PollData;
  now: number;
  decryption?: PollDecryption;
  actionKey: string | null;
  onVote: (pollId: number, optionIndex: number) => Promise<void>;
  onFinalize: (pollId: number) => Promise<void>;
  onDecrypt: (pollId: number) => Promise<PollDecryption>;
  onPublish: (pollId: number) => Promise<void>;
  isConnected: boolean;
};

const formatDate = (seconds: number) => new Date(seconds * 1000).toLocaleString();

export function PollCard({
  poll,
  now,
  decryption,
  actionKey,
  onVote,
  onFinalize,
  onDecrypt,
  onPublish,
  isConnected,
}: Props) {
  const [choice, setChoice] = useState(0);

  const status = useMemo(() => {
    if (poll.resultsPublished) return 'published';
    if (poll.ended) return 'decryptable';
    if (now >= poll.endTime) return 'awaiting-finalize';
    if (now >= poll.startTime) return 'live';
    return 'scheduled';
  }, [poll, now]);

  const isVoting = actionKey === `vote-${poll.id}`;
  const isFinalizing = actionKey === `finalize-${poll.id}`;
  const isPublishing = actionKey === `publish-${poll.id}`;
  const isDecrypting = actionKey === `decrypt-${poll.id}`;

  const statusLabel: Record<string, string> = {
    scheduled: 'Scheduled',
    live: 'Live',
    'awaiting-finalize': 'Ended — needs finalize',
    decryptable: 'Finalized — decrypt to view',
    published: 'Published on-chain',
  };

  const countsToShow = poll.resultsPublished ? poll.publishedCounts : decryption?.counts;

  return (
    <div className="poll-card">
      <div className="poll-card__header">
        <div>
          <p className="eyebrow">Poll #{poll.id + 1}</p>
          <h4>{poll.title || 'Untitled poll'}</h4>
        </div>
        <span className={`status ${status}`}>{statusLabel[status]}</span>
      </div>

      {poll.description && <p className="muted">{poll.description}</p>}

      <div className="meta">
        <div>
          <p className="meta-label">Opens</p>
          <p className="meta-value">{formatDate(poll.startTime)}</p>
        </div>
        <div>
          <p className="meta-label">Closes</p>
          <p className="meta-value">{formatDate(poll.endTime)}</p>
        </div>
        <div>
          <p className="meta-label">You</p>
          <p className="meta-value">{poll.hasVoted ? 'Voted' : 'Not yet'}</p>
        </div>
      </div>

      <div className="options-list">
        {poll.options.map((opt, idx) => (
          <label key={idx} className={`option ${choice === idx ? 'selected' : ''}`}>
            <input
              type="radio"
              name={`choice-${poll.id}`}
              checked={choice === idx}
              onChange={() => setChoice(idx)}
              disabled={!isConnected || poll.hasVoted || status !== 'live' || isVoting}
            />
            <div className="option-content">
              <div>
                <p className="option-name">{opt}</p>
                {countsToShow && (
                  <p className="muted">
                    {poll.resultsPublished ? 'On-chain tally' : 'Preview'}: {countsToShow[idx] ?? 0}
                  </p>
                )}
              </div>
            </div>
          </label>
        ))}
      </div>

      <div className="actions">
        {status === 'live' && (
          <button
            className="primary"
            onClick={() => onVote(poll.id, choice)}
            disabled={!isConnected || poll.hasVoted || isVoting}
          >
            {poll.hasVoted ? 'You already voted' : isVoting ? 'Submitting...' : 'Cast encrypted vote'}
          </button>
        )}

        {status === 'awaiting-finalize' && (
          <button className="primary" onClick={() => onFinalize(poll.id)} disabled={isFinalizing}>
            {isFinalizing ? 'Finalizing...' : 'Finalize poll'}
          </button>
        )}

        {status === 'decryptable' && (
          <div className="cta-row">
            <button className="secondary" onClick={() => onDecrypt(poll.id)} disabled={isDecrypting}>
              {isDecrypting ? 'Decrypting...' : 'Decrypt results'}
            </button>
            <button className="primary" onClick={() => onPublish(poll.id)} disabled={isPublishing}>
              {isPublishing ? 'Publishing...' : 'Publish on-chain'}
            </button>
          </div>
        )}

        {status === 'published' && <div className="pill success">Results anchored on-chain</div>}
        {!isConnected && <p className="muted">Connect your wallet to interact.</p>}
      </div>
    </div>
  );
}
