import { useState } from 'react';
import { MONTH_NAMES } from '../utils/format';

export default function NewMonthModal({ months, onClose, onCreate }) {
  const [year, setYear] = useState(() => new Date().getFullYear());
  const [month, setMonth] = useState(() => new Date().getMonth() + 1);
  const [copyFromId, setCopyFromId] = useState(
    months.length > 0 ? String(months[0].id) : ''
  );
  const [includeDefaultExpenses, setIncludeDefaultExpenses] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await onCreate({
        year: Number(year),
        month: Number(month),
        copyMembersFromMonthId: copyFromId ? Number(copyFromId) : null,
        includeDefaultExpenses,
      });
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className="modal-card" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3>Open New Month Calculation</h3>
          <button className="btn btn-xs btn-ghost" onClick={onClose}>
            ✕
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="modal-body">
            {error && (
              <div
                style={{
                  padding: '8px 12px',
                  borderRadius: 6,
                  background: 'var(--red-soft)',
                  color: 'var(--red)',
                  fontSize: 13,
                }}
              >
                {error}
              </div>
            )}

            <div className="row-2col">
              <div className="field">
                <label>Month</label>
                <select
                  className="select"
                  value={month}
                  onChange={(e) => setMonth(Number(e.target.value))}
                >
                  {MONTH_NAMES.map((name, idx) => (
                    <option key={name} value={idx + 1}>
                      {name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field">
                <label>Year</label>
                <input
                  className="input"
                  type="number"
                  min="2020"
                  max="2100"
                  value={year}
                  onChange={(e) => setYear(Number(e.target.value))}
                  required
                />
              </div>
            </div>

            {months.length > 0 && (
              <div className="field">
                <label>Copy Members From Previous Month</label>
                <select
                  className="select"
                  value={copyFromId}
                  onChange={(e) => setCopyFromId(e.target.value)}
                >
                  <option value="">Start with empty member list</option>
                  {months.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.title} ({m.member_count} members)
                    </option>
                  ))}
                </select>
              </div>
            )}

            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={includeDefaultExpenses}
                onChange={(e) => setIncludeDefaultExpenses(e.target.checked)}
              />
              <span>
                Pre-fill common expense rows (Rent, Electricity, Gas, Water, WiFi, Maid)
              </span>
            </label>
          </div>

          <div className="modal-footer">
            <button type="button" className="btn" onClick={onClose}>
              Cancel
            </button>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={submitting}
            >
              {submitting ? 'Opening...' : `Open ${MONTH_NAMES[month - 1]} ${year}`}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
