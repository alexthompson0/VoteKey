import { useState } from 'react';
import type { FormEvent } from 'react';
import '../styles/CreatePollForm.css';

export type NewPollPayload = {
  title: string;
  description: string;
  options: string[];
  startTime: number;
  endTime: number;
};

type Props = {
  onCreate: (payload: NewPollPayload) => Promise<void>;
  disabled?: boolean;
};

const toLocalInput = (date: Date) => date.toISOString().slice(0, 16);

export function CreatePollForm({ onCreate, disabled }: Props) {
  const defaultStart = toLocalInput(new Date(Date.now() + 2 * 60 * 1000));
  const defaultEnd = toLocalInput(new Date(Date.now() + 62 * 60 * 1000));

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [optionInputs, setOptionInputs] = useState<string[]>(['Option 1', 'Option 2']);
  const [start, setStart] = useState(defaultStart);
  const [end, setEnd] = useState(defaultEnd);
  const [error, setError] = useState<string | null>(null);

  const handleOptionChange = (index: number, value: string) => {
    const next = [...optionInputs];
    next[index] = value;
    setOptionInputs(next);
  };

  const addOption = () => {
    if (optionInputs.length >= 4) return;
    setOptionInputs([...optionInputs, `Option ${optionInputs.length + 1}`]);
  };

  const removeOption = (index: number) => {
    if (optionInputs.length <= 2) return;
    const next = optionInputs.filter((_, i) => i !== index);
    setOptionInputs(next);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);

    try {
      const startTime = Math.floor(new Date(start).getTime() / 1000);
      const endTime = Math.floor(new Date(end).getTime() / 1000);

      if (!title.trim()) {
        throw new Error('Add a title for the poll.');
      }
      const cleanedOptions = optionInputs.map((opt) => opt.trim()).filter(Boolean);
      if (cleanedOptions.length < 2 || cleanedOptions.length > 4) {
        throw new Error('Provide between 2 and 4 options.');
      }
      if (endTime <= startTime) {
        throw new Error('End time must be after the start time.');
      }
      if (endTime <= Math.floor(Date.now() / 1000)) {
        throw new Error('End time must be in the future.');
      }

      await onCreate({
        title,
        description,
        options: cleanedOptions,
        startTime,
        endTime,
      });

      setTitle('');
      setDescription('');
      setOptionInputs(['Option 1', 'Option 2']);
      setStart(defaultStart);
      setEnd(defaultEnd);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create poll.');
    }
  };

  return (
    <form className="create-form" onSubmit={submit}>
      <div className="form-header">
        <div>
          <p className="eyebrow">Create a new poll</p>
          <h4>Encrypted choices, timed voting window.</h4>
        </div>
        <button className="primary" type="submit" disabled={disabled}>
          Launch poll
        </button>
      </div>

      <label className="field">
        <span>Title</span>
        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Quarterly treasury allocation"
          required
        />
      </label>

      <label className="field">
        <span>Description</span>
        <textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Give voters context about what each option means."
          rows={3}
        />
      </label>

      <div className="grid two">
        <label className="field">
          <span>Starts at</span>
          <input type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} required />
        </label>
        <label className="field">
          <span>Ends at</span>
          <input type="datetime-local" value={end} onChange={(e) => setEnd(e.target.value)} required />
        </label>
      </div>

      <div className="options">
        <div className="options-header">
          <span>Options</span>
          <button type="button" className="ghost" onClick={addOption} disabled={optionInputs.length >= 4}>
            Add option
          </button>
        </div>
        {optionInputs.map((opt, idx) => (
          <div className="option-row" key={idx}>
            <input
              type="text"
              value={opt}
              onChange={(e) => handleOptionChange(idx, e.target.value)}
              required
            />
            {optionInputs.length > 2 && (
              <button type="button" className="icon-button" onClick={() => removeOption(idx)}>
                ×
              </button>
            )}
          </div>
        ))}
      </div>

      {error && <p className="form-error">{error}</p>}
    </form>
  );
}
