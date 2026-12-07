import { useMemo, useState } from 'react';
import {
  defaultDateForMonth,
  formatCurrency,
  round2,
} from '../utils/format';

export default function DepositsTab({
  month,
  members,
  deposits,
  isLocked,
  onAddDeposit,
  onUpdateDeposit,
  onDeleteDeposit,
  onQuickAddMember,
}) {
  const [selectedMemberId, setSelectedMemberId] = useState(
    () => (members[0]?.id ? String(members[0].id) : '')
  );
  const [date, setDate] = useState(() => defaultDateForMonth(month.year, month.month));
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [filterMemberId, setFilterMemberId] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [editDraft, setEditDraft] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const memberId = members.some((m) => String(m.id) === selectedMemberId)
    ? selectedMemberId
    : members[0]?.id
      ? String(members[0].id)
      : '';

  const memberTotals = useMemo(() => {
    const map = new Map();
    for (const d of deposits) {
      map.set(d.member_id, round2((map.get(d.member_id) || 0) + Number(d.amount || 0)));
    }
    return members.map((m) => ({
      ...m,
      total: map.get(m.id) || 0,
    }));
  }, [members, deposits]);

  const filteredDeposits = useMemo(() => {
    if (!filterMemberId) return deposits;
    return deposits.filter((d) => String(d.member_id) === filterMemberId);
  }, [deposits, filterMemberId]);

  const filteredTotal = useMemo(
    () => round2(filteredDeposits.reduce((acc, d) => acc + Number(d.amount || 0), 0)),
    [filteredDeposits]
  );

  async function handleSubmit(e) {
    e.preventDefault();
    if (!memberId || !amount || isLocked) return;
    setSubmitting(true);
    try {
      await onAddDeposit({
        member_id: Number(memberId),
        date,
        amount: Number(amount),
        note: note.trim(),
      });
      setAmount('');
      setNote('');
    } finally {
      setSubmitting(false);
    }
  }

  function startEdit(d) {
    setEditingId(d.id);
    setEditDraft({
      member_id: String(d.member_id),
      date: d.date,
      amount: String(d.amount),
      note: d.note || '',
    });
  }

  async function saveEdit(id) {
    if (!editDraft) return;
    await onUpdateDeposit(id, {
      member_id: Number(editDraft.member_id),
      date: editDraft.date,
      amount: Number(editDraft.amount),
      note: editDraft.note.trim(),
    });
    setEditingId(null);
    setEditDraft(null);
  }

  if (members.length === 0) {
    return (
      <div className="card">
        <div className="empty-inline">
          <h3 style={{ margin: '0 0 6px' }}>No members added yet</h3>
          <p style={{ margin: '0 0 14px' }}>
            Add mess members first before recording deposits.
          </p>
          {!isLocked && (
            <button className="btn btn-primary" onClick={onQuickAddMember}>
              + Add Member
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <>
      {/* Per-Member Deposit Summary Pills */}
      <div className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">Member Deposit Totals</h2>
            <div className="card-sub">Click any member pill to filter deposit entries</div>
          </div>
          {filterMemberId && (
            <button
              className="btn btn-xs"
              onClick={() => setFilterMemberId('')}
            >
              Show All Members
            </button>
          )}
        </div>
        <div className="card-body">
          <div className="member-pills">
            {memberTotals.map((m) => {
              const active = filterMemberId === String(m.id);
              return (
                <button
                  key={m.id}
                  type="button"
                  className="member-pill"
                  style={{
                    cursor: 'pointer',
                    borderColor: active ? 'var(--green)' : undefined,
                    background: active ? 'var(--green-soft)' : undefined,
                  }}
                  onClick={() =>
                    setFilterMemberId(active ? '' : String(m.id))
                  }
                >
                  <span>{m.name}</span>
                  <strong>{formatCurrency(m.total)}</strong>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Add Deposit Form */}
      {!isLocked && (
        <div className="card">
          <div className="card-header">
            <h2 className="card-title">Record Deposit</h2>
          </div>
          <div className="card-body">
            <form className="ledger-form" onSubmit={handleSubmit}>
              <div className="field">
                <label>Member</label>
                <select
                  className="select"
                  value={memberId}
                  onChange={(e) => setSelectedMemberId(e.target.value)}
                  required
                >
                  {members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </div>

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
                <label>Amount (৳)</label>
                <input
                  className="input"
                  type="number"
                  min="0.01"
                  step="any"
                  placeholder="e.g. 5000"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  required
                />
              </div>

              <div className="field">
                <label>Note (optional)</label>
                <input
                  className="input"
                  type="text"
                  placeholder="e.g. Opening deposit, bKash"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
              </div>

              <button
                type="submit"
                className="btn btn-primary"
                style={{ height: 36 }}
                disabled={submitting || !amount}
              >
                {submitting ? 'Saving...' : '+ Add Deposit'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Deposit History Ledger */}
      <div className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">
              Deposit Ledger ({filteredDeposits.length})
            </h2>
          </div>
          <span className="badge badge-green">
            Total: {formatCurrency(filteredTotal)}
          </span>
        </div>

        {filteredDeposits.length === 0 ? (
          <div className="empty-inline">
            No deposits recorded yet for this selection.
          </div>
        ) : (
          <div className="data-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Member</th>
                  <th>Note</th>
                  <th className="num">Amount</th>
                  {!isLocked && <th style={{ width: 130, textAlign: 'right' }}>Actions</th>}
                </tr>
              </thead>
              <tbody>
                {filteredDeposits.map((d) => {
                  const isEditing = editingId === d.id && editDraft;
                  return (
                    <tr key={d.id}>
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
                          d.date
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
                            {members.map((m) => (
                              <option key={m.id} value={m.id}>
                                {m.name}
                              </option>
                            ))}
                          </select>
                        ) : (
                          d.member_name
                        )}
                      </td>
                      <td className="text-muted">
                        {isEditing ? (
                          <input
                            className="input input-sm"
                            value={editDraft.note}
                            onChange={(e) =>
                              setEditDraft({ ...editDraft, note: e.target.value })
                            }
                          />
                        ) : (
                          d.note || '—'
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
                          formatCurrency(d.amount)
                        )}
                      </td>
                      {!isLocked && (
                        <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                          {isEditing ? (
                            <>
                              <button
                                className="btn btn-xs btn-primary"
                                onClick={() => saveEdit(d.id)}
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
                                onClick={() => startEdit(d)}
                                style={{ marginRight: 4 }}
                              >
                                Edit
                              </button>
                              <button
                                className="btn btn-xs btn-ghost"
                                style={{ color: 'var(--red)' }}
                                onClick={() => onDeleteDeposit(d.id)}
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
                  <td colSpan={3}>Total</td>
                  <td className="num">{formatCurrency(filteredTotal)}</td>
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
