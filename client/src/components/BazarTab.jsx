import { useMemo, useState } from 'react';
import {
  defaultDateForMonth,
  formatCurrency,
  formatMeal,
  round2,
} from '../utils/format';

export default function BazarTab({
  month,
  members,
  bazars,
  totalMeals,
  mealRate,
  isLocked,
  onAddBazar,
  onUpdateBazar,
  onDeleteBazar,
}) {
  const [date, setDate] = useState(() => defaultDateForMonth(month.year, month.month));
  const [memberId, setMemberId] = useState('');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [editDraft, setEditDraft] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const totalBazar = useMemo(
    () => round2(bazars.reduce((acc, b) => acc + Number(b.amount || 0), 0)),
    [bazars]
  );

  async function handleSubmit(e) {
    e.preventDefault();
    if (!amount || isLocked) return;
    setSubmitting(true);
    try {
      await onAddBazar({
        date,
        member_id: memberId ? Number(memberId) : null,
        description: description.trim(),
        amount: Number(amount),
      });
      setDescription('');
      setAmount('');
    } finally {
      setSubmitting(false);
    }
  }

  function startEdit(b) {
    setEditingId(b.id);
    setEditDraft({
      date: b.date,
      member_id: b.member_id ? String(b.member_id) : '',
      description: b.description || '',
      amount: String(b.amount),
    });
  }

  async function saveEdit(id) {
    if (!editDraft) return;
    await onUpdateBazar(id, {
      date: editDraft.date,
      member_id: editDraft.member_id ? Number(editDraft.member_id) : null,
      description: editDraft.description.trim(),
      amount: Number(editDraft.amount),
    });
    setEditingId(null);
    setEditDraft(null);
  }

  return (
    <>
      {/* Quick Bazar Metrics */}
      <div className="kpi-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))' }}>
        <div className="kpi-card">
          <span className="kpi-label">Total Bazar</span>
          <span className="kpi-value">{formatCurrency(totalBazar)}</span>
          <span className="kpi-hint">{bazars.length} shopping entries</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">Total Meals</span>
          <span className="kpi-value">{formatMeal(totalMeals) || '0'}</span>
          <span className="kpi-hint">From daily meal sheet</span>
        </div>
        <div className="kpi-card accent-green">
          <span className="kpi-label">Current Meal Rate</span>
          <span className="kpi-value">{formatCurrency(mealRate)}</span>
          <span className="kpi-hint">Total Bazar ÷ Total Meals</span>
        </div>
      </div>

      {/* Add Bazar Form */}
      {!isLocked && (
        <div className="card">
          <div className="card-header">
            <h2 className="card-title">Add Bazar Entry</h2>
          </div>
          <div className="card-body">
            <form className="ledger-form" onSubmit={handleSubmit}>
              <div className="field">
                <label>Date</label>
                <input
                  className="input"
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  required
                />
              </div>

              <div className="field">
                <label>Shopper (optional)</label>
                <select
                  className="select"
                  value={memberId}
                  onChange={(e) => setMemberId(e.target.value)}
                >
                  <option value="">— Select member —</option>
                  {members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field" style={{ gridColumn: 'span 2' }}>
                <label>Items / Description</label>
                <input
                  className="input"
                  type="text"
                  placeholder="e.g. Rice 25kg, Oil, Chicken, Vegetables"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </div>

              <div className="field">
                <label>Amount (৳)</label>
                <input
                  className="input"
                  type="number"
                  min="0.01"
                  step="any"
                  placeholder="e.g. 1450"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  required
                />
              </div>

              <button
                type="submit"
                className="btn btn-primary"
                style={{ height: 36 }}
                disabled={submitting || !amount}
              >
                {submitting ? 'Saving...' : '+ Add Bazar'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Bazar Ledger */}
      <div className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">Bazar List ({bazars.length})</h2>
            <div className="card-sub">
              Daily food & grocery purchases used to calculate the monthly meal rate
            </div>
          </div>
          <span className="badge badge-green">
            Total: {formatCurrency(totalBazar)}
          </span>
        </div>

        {bazars.length === 0 ? (
          <div className="empty-inline">
            No bazar entries recorded yet for {month.title}.
          </div>
        ) : (
          <div className="data-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Shopper</th>
                  <th>Items / Description</th>
                  <th className="num">Amount</th>
                  {!isLocked && <th style={{ width: 130, textAlign: 'right' }}>Actions</th>}
                </tr>
              </thead>
              <tbody>
                {bazars.map((b) => {
                  const isEditing = editingId === b.id && editDraft;
                  return (
                    <tr key={b.id}>
                      <td>
                        {isEditing ? (
                          <input
                            className="input input-sm"
                            type="date"
                            value={editDraft.date}
                            onChange={(e) =>
                              setEditDraft({ ...editDraft, date: e.target.value })
                            }
                          />
                        ) : (
                          b.date
                        )}
                      </td>
                      <td style={{ fontWeight: 500 }}>
                        {isEditing ? (
                          <select
                            className="select input-sm"
                            value={editDraft.member_id}
                            onChange={(e) =>
                              setEditDraft({ ...editDraft, member_id: e.target.value })
                            }
                          >
                            <option value="">— None —</option>
                            {members.map((m) => (
                              <option key={m.id} value={m.id}>
                                {m.name}
                              </option>
                            ))}
                          </select>
                        ) : (
                          b.resolved_shopper || '—'
                        )}
                      </td>
                      <td className="text-muted">
                        {isEditing ? (
                          <input
                            className="input input-sm"
                            style={{ width: '100%' }}
                            value={editDraft.description}
                            onChange={(e) =>
                              setEditDraft({ ...editDraft, description: e.target.value })
                            }
                          />
                        ) : (
                          b.description || '—'
                        )}
                      </td>
                      <td className="num" style={{ fontWeight: 600 }}>
                        {isEditing ? (
                          <input
                            className="input input-sm"
                            style={{ width: 100, textAlign: 'right' }}
                            type="number"
                            min="0.01"
                            step="any"
                            value={editDraft.amount}
                            onChange={(e) =>
                              setEditDraft({ ...editDraft, amount: e.target.value })
                            }
                          />
                        ) : (
                          formatCurrency(b.amount)
                        )}
                      </td>
                      {!isLocked && (
                        <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                          {isEditing ? (
                            <>
                              <button
                                className="btn btn-xs btn-primary"
                                onClick={() => saveEdit(b.id)}
                                style={{ marginRight: 4 }}
                              >
                                Save
                              </button>
                              <button
                                className="btn btn-xs"
                                onClick={() => {
                                  setEditingId(null);
                                  setEditDraft(null);
                                }}
                              >
                                Cancel
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                className="btn btn-xs btn-ghost"
                                onClick={() => startEdit(b)}
                                style={{ marginRight: 4 }}
                              >
                                Edit
                              </button>
                              <button
                                className="btn btn-xs btn-ghost"
                                style={{ color: 'var(--red)' }}
                                onClick={() => onDeleteBazar(b.id)}
                              >
                                Delete
                              </button>
                            </>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={3}>Total Bazar</td>
                  <td className="num">{formatCurrency(totalBazar)}</td>
                  {!isLocked && <td />}
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
