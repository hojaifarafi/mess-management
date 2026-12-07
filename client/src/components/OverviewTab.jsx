import { useState } from 'react';
import {
  downloadCsv,
  formatCurrency,
  formatMeal,
} from '../utils/format';

export default function OverviewTab({
  month,
  members,
  summary,
  isLocked,
  onAddMember,
  onRenameMember,
  onDeleteMember,
  onNavigateTab,
}) {
  const [newMemberName, setNewMemberName] = useState('');
  const [adding, setAdding] = useState(false);
  const [editingMemberId, setEditingMemberId] = useState(null);
  const [editingName, setEditingName] = useState('');

  async function handleAddMember(e) {
    e.preventDefault();
    if (!newMemberName.trim() || isLocked) return;
    setAdding(true);
    try {
      await onAddMember(newMemberName.trim());
      setNewMemberName('');
    } finally {
      setAdding(false);
    }
  }

  async function handleSaveRename(memberId) {
    if (!editingName.trim()) {
      setEditingMemberId(null);
      return;
    }
    await onRenameMember(memberId, editingName.trim());
    setEditingMemberId(null);
  }

  function handleExportSummaryCsv() {
    const header = [
      'Member',
      'Total Meals',
      'Meal Rate',
      'Meal Cost',
      'Shared Expenses',
      'Total Cost',
      'Total Deposit',
      'Final Balance',
      'Status',
    ];
    const rows = summary.members.map((m) => [
      m.name,
      m.totalMeals,
      summary.mealRate,
      m.mealCost,
      m.totalExpense,
      m.totalCost,
      m.totalDeposit,
      m.balance,
      m.balance > 0 ? 'Receive' : m.balance < 0 ? 'Due' : 'Settled',
    ]);
    const totalRow = [
      'TOTAL',
      summary.totalMeals,
      summary.mealRate,
      summary.totalMeals > 0 ? summary.totalBazar : 0,
      summary.totalExpense,
      summary.totalCost,
      summary.totalDeposit,
      summary.netBalance,
      '',
    ];
    downloadCsv(
      `mess-summary-${month.year}-${String(month.month).padStart(2, '0')}.csv`,
      [header, ...rows, totalRow]
    );
  }

  return (
    <>
      {/* Top KPI Cards */}
      <div className="kpi-grid">
        <div className="kpi-card">
          <span className="kpi-label">Total Deposit</span>
          <span className="kpi-value">{formatCurrency(summary.totalDeposit)}</span>
          <span className="kpi-hint">{members.length} members</span>
        </div>

        <div className="kpi-card">
          <span className="kpi-label">Total Bazar</span>
          <span className="kpi-value">{formatCurrency(summary.totalBazar)}</span>
          <span className="kpi-hint">
            Bazar cash: {formatCurrency(summary.bazarBalance)}
          </span>
        </div>

        <div className="kpi-card">
          <span className="kpi-label">Total Meals</span>
          <span className="kpi-value">{formatMeal(summary.totalMeals) || '0'}</span>
          <span className="kpi-hint">Recorded in meal sheet</span>
        </div>

        <div className="kpi-card accent-green">
          <span className="kpi-label">Meal Rate</span>
          <span className="kpi-value">{formatCurrency(summary.mealRate)}</span>
          <span className="kpi-hint">Total Bazar ÷ Total Meals</span>
        </div>

        <div className="kpi-card">
          <span className="kpi-label">Shared Expenses</span>
          <span className="kpi-value">{formatCurrency(summary.totalExpense)}</span>
          <span className="kpi-hint">Rent, bills & utilities</span>
        </div>

        <div className="kpi-card">
          <span className="kpi-label">Net Mess Balance</span>
          <span
            className="kpi-value"
            style={{
              color:
                summary.netBalance > 0
                  ? 'var(--green)'
                  : summary.netBalance < 0
                    ? 'var(--red)'
                    : 'var(--text)',
            }}
          >
            {formatCurrency(summary.netBalance)}
          </span>
          <span className="kpi-hint">Deposit − Total Cost</span>
        </div>
      </div>

      {/* Main Overview Layout: Balance Table + Member Manager */}
      <div className="overview-layout">
        {/* Final Member-wise Calculation Table */}
        <div className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">Monthly Balance & Settlement — {month.title}</h2>
              <div className="card-sub">
                Balance = Deposit − (Meals × Meal Rate + Shared Expenses)
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button
                className="btn btn-sm"
                onClick={() => onNavigateTab('meals')}
              >
                Open Meal Sheet
              </button>
              <button
                className="btn btn-sm"
                onClick={() => onNavigateTab('expenses')}
              >
                Open Expense Sheet
              </button>
              <button
                className="btn btn-sm"
                onClick={handleExportSummaryCsv}
                disabled={members.length === 0}
              >
                Export CSV
              </button>
            </div>
          </div>

          {summary.members.length === 0 ? (
            <div className="empty-inline">
              <p style={{ margin: 0 }}>
                Add members using the panel on the right to begin this month's calculation.
              </p>
            </div>
          ) : (
            <div className="data-table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Member</th>
                    <th className="num">Meals</th>
                    <th className="num">Meal Cost</th>
                    <th className="num">Expenses</th>
                    <th className="num">Total Cost</th>
                    <th className="num">Deposit</th>
                    <th className="num">Balance</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {summary.members.map((m) => (
                    <tr key={m.member_id}>
                      <td style={{ fontWeight: 600 }}>{m.name}</td>
                      <td className="num">{formatMeal(m.totalMeals) || '0'}</td>
                      <td className="num">{formatCurrency(m.mealCost)}</td>
                      <td className="num">{formatCurrency(m.totalExpense)}</td>
                      <td className="num" style={{ fontWeight: 600 }}>
                        {formatCurrency(m.totalCost)}
                      </td>
                      <td className="num">{formatCurrency(m.totalDeposit)}</td>
                      <td
                        className="num"
                        style={{
                          fontWeight: 700,
                          color:
                            m.balance > 0
                              ? 'var(--green)'
                              : m.balance < 0
                                ? 'var(--red)'
                                : 'var(--text-secondary)',
                        }}
                      >
                        {m.balance > 0 ? `+${formatCurrency(m.balance)}` : formatCurrency(m.balance)}
                      </td>
                      <td>
                        {m.balance > 0 ? (
                          <span className="badge badge-green">Receive</span>
                        ) : m.balance < 0 ? (
                          <span className="badge badge-red">Due</span>
                        ) : (
                          <span className="badge badge-gray">Settled</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td>Total ({summary.members.length})</td>
                    <td className="num">{formatMeal(summary.totalMeals) || '0'}</td>
                    <td className="num">
                      {formatCurrency(summary.totalMeals > 0 ? summary.totalBazar : 0)}
                    </td>
                    <td className="num">{formatCurrency(summary.totalExpense)}</td>
                    <td className="num">{formatCurrency(summary.totalCost)}</td>
                    <td className="num">{formatCurrency(summary.totalDeposit)}</td>
                    <td
                      className="num"
                      style={{
                        color:
                          summary.netBalance > 0
                            ? 'var(--green)'
                            : summary.netBalance < 0
                              ? 'var(--red)'
                              : 'var(--text)',
                      }}
                    >
                      {summary.netBalance > 0
                        ? `+${formatCurrency(summary.netBalance)}`
                        : formatCurrency(summary.netBalance)}
                    </td>
                    <td />
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </div>

        {/* Member Management Panel */}
        <div className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">Members ({members.length})</h2>
              <div className="card-sub">Manage members in this month</div>
            </div>
          </div>

          <div className="card-body">
            {!isLocked && (
              <form className="inline-add-form" onSubmit={handleAddMember}>
                <input
                  className="input"
                  placeholder="Enter member name..."
                  value={newMemberName}
                  onChange={(e) => setNewMemberName(e.target.value)}
                />
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={adding || !newMemberName.trim()}
                >
                  Add
                </button>
              </form>
            )}

            {members.length === 0 ? (
              <p className="text-muted" style={{ margin: '8px 0 0', fontSize: 13 }}>
                No members yet. Add your mess members by name above.
              </p>
            ) : (
              <div className="member-list">
                {members.map((member) => {
                  const isEditing = editingMemberId === member.id;
                  return (
                    <div key={member.id} className="member-row">
                      <div className="member-row-left">
                        <span className="member-avatar">
                          {member.name.charAt(0).toUpperCase()}
                        </span>
                        {isEditing ? (
                          <input
                            className="input input-sm"
                            style={{ flex: 1 }}
                            autoFocus
                            value={editingName}
                            onChange={(e) => setEditingName(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') handleSaveRename(member.id);
                              if (e.key === 'Escape') setEditingMemberId(null);
                            }}
                            onBlur={() => handleSaveRename(member.id)}
                          />
                        ) : (
                          <span className="member-name" title={member.name}>
                            {member.name}
                          </span>
                        )}
                      </div>

                      {!isLocked && !isEditing && (
                        <div className="member-actions">
                          <button
                            className="btn btn-xs btn-ghost"
                            title="Rename member"
                            onClick={() => {
                              setEditingMemberId(member.id);
                              setEditingName(member.name);
                            }}
                          >
                            Edit
                          </button>
                          <button
                            className="btn btn-xs btn-ghost"
                            style={{ color: 'var(--red)' }}
                            title="Remove member"
                            onClick={() => onDeleteMember(member.id, member.name)}
                          >
                            ✕
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
