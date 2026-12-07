import { useMemo, useRef, useState } from 'react';
import {
  colIndexToLetter,
  downloadCsv,
  formatCurrency,
  formatMoney,
  round2,
} from '../utils/format';

export default function ExpenseSheet({
  month,
  members,
  expenseItems,
  expenseCells,
  isLocked,
  onAddExpenseItem,
  onUpdateExpenseItem,
  onDeleteExpenseItem,
  onBatchUpdateExpenseCells,
  onQuickAddMember,
}) {
  const [rawSelected, setSelected] = useState({ row: 0, col: 0 });
  const [editing, setEditing] = useState(null); // { row, col, value }
  const [formulaDraft, setFormulaDraft] = useState(null);

  // Quick inline add row form in toolbar
  const [newName, setNewName] = useState('');
  const [newSplitTotal, setNewSplitTotal] = useState('');
  const [adding, setAdding] = useState(false);

  const viewportRef = useRef(null);

  const totalCols = 2 + members.length; // 0: Name, 1: Split Equally, 2+: Members

  const selected = {
    row:
      expenseItems.length > 0
        ? Math.max(0, Math.min(expenseItems.length - 1, rawSelected.row))
        : 0,
    col: Math.max(0, Math.min(totalCols - 1, rawSelected.col)),
  };

  const rowTotals = useMemo(() => {
    return expenseItems.map((item) => {
      let sum = 0;
      for (const m of members) {
        sum += Number(expenseCells[`${item.id}:${m.id}`] || 0);
      }
      return round2(sum);
    });
  }, [expenseItems, members, expenseCells]);

  const memberTotals = useMemo(() => {
    return members.map((m) => {
      let sum = 0;
      for (const item of expenseItems) {
        sum += Number(expenseCells[`${item.id}:${m.id}`] || 0);
      }
      return round2(sum);
    });
  }, [expenseItems, members, expenseCells]);

  const grandTotal = useMemo(
    () => round2(memberTotals.reduce((acc, n) => acc + n, 0)),
    [memberTotals]
  );

  function getCellDisplayRaw(row, col) {
    const item = expenseItems[row];
    if (!item) return '';
    if (col === 0) return item.name;
    if (col === 1) return rowTotals[row] > 0 ? String(rowTotals[row]) : '';
    const member = members[col - 2];
    if (!member) return '';
    const val = expenseCells[`${item.id}:${member.id}`];
    return val ? String(val) : '';
  }

  const formulaText =
    formulaDraft !== null
      ? formulaDraft
      : editing
        ? editing.value
        : expenseItems.length === 0
          ? ''
          : getCellDisplayRaw(selected.row, selected.col);

  function clampCell(row, col) {
    return {
      row: Math.max(0, Math.min(expenseItems.length - 1, row)),
      col: Math.max(0, Math.min(totalCols - 1, col)),
    };
  }

  function parseAmount(raw) {
    const trimmed = String(raw ?? '').trim();
    if (trimmed === '') return 0;
    const num = Number(trimmed);
    if (!Number.isFinite(num) || num < 0) return null;
    return round2(num);
  }

  function commitValue(row, col, rawVal) {
    if (isLocked) return;
    const item = expenseItems[row];
    if (!item) return;

    if (col === 0) {
      const trimmed = String(rawVal ?? '').trim();
      if (trimmed && trimmed !== item.name) {
        onUpdateExpenseItem(item.id, { name: trimmed });
      }
      return;
    }

    const parsed = parseAmount(rawVal);
    if (parsed === null) return;

    if (col === 1) {
      // Split total equally across all members in this row
      if (members.length === 0) return;
      if (parsed === rowTotals[row]) return;
      const perMember = round2(parsed / members.length);
      const entries = members.map((m) => ({
        expense_item_id: item.id,
        member_id: m.id,
        amount: perMember,
      }));
      onBatchUpdateExpenseCells(entries);
      return;
    }

    const member = members[col - 2];
    if (!member) return;
    const current = Number(expenseCells[`${item.id}:${member.id}`] || 0);
    if (current === parsed) return;
    onBatchUpdateExpenseCells([
      { expense_item_id: item.id, member_id: member.id, amount: parsed },
    ]);
  }

  function startEdit(row, col, initialValue) {
    if (isLocked || !expenseItems[row]) return;
    const startVal =
      initialValue !== undefined ? initialValue : getCellDisplayRaw(row, col);
    setSelected({ row, col });
    setEditing({ row, col, value: startVal });
  }

  function finishEdit(moveDelta = null) {
    if (!editing) return;
    const { row, col, value } = editing;
    commitValue(row, col, value);
    setEditing(null);
    if (moveDelta) {
      setSelected(clampCell(row + moveDelta.dRow, col + moveDelta.dCol));
    }
    viewportRef.current?.focus();
  }

  function cancelEdit() {
    setEditing(null);
    viewportRef.current?.focus();
  }

  function handleViewportKeyDown(e) {
    if (expenseItems.length === 0 || editing) return;
    const { row, col } = selected;

    if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelected(clampCell(row - 1, col));
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelected(clampCell(row + 1, col));
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      setSelected(clampCell(row, col - 1));
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      setSelected(clampCell(row, col + 1));
    } else if (e.key === 'Tab') {
      e.preventDefault();
      const nextCol = e.shiftKey ? col - 1 : col + 1;
      if (nextCol >= totalCols) {
        setSelected(clampCell(row + 1, 0));
      } else if (nextCol < 0) {
        setSelected(clampCell(row - 1, totalCols - 1));
      } else {
        setSelected({ row, col: nextCol });
      }
    } else if (e.key === 'Enter' || e.key === 'F2') {
      e.preventDefault();
      startEdit(row, col);
    } else if (e.key === 'Backspace' || e.key === 'Delete') {
      if (col >= 1) {
        e.preventDefault();
        commitValue(row, col, '0');
      }
    } else if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key.length === 1) {
      if (col === 0) {
        e.preventDefault();
        startEdit(row, col, e.key);
      } else if (/^[0-9.]$/.test(e.key)) {
        e.preventDefault();
        startEdit(row, col, e.key);
      }
    }
  }

  function handleCellInputKeyDown(e) {
    if (e.key === 'Enter') {
      e.preventDefault();
      finishEdit({ dRow: e.shiftKey ? -1 : 1, dCol: 0 });
    } else if (e.key === 'Tab') {
      e.preventDefault();
      finishEdit({ dRow: 0, dCol: e.shiftKey ? -1 : 1 });
    } else if (e.key === 'Escape') {
      e.preventDefault();
      cancelEdit();
    }
  }

  function handlePaste(e) {
    if (isLocked || editing || expenseItems.length === 0 || selected.col < 2) {
      return;
    }
    const text = e.clipboardData?.getData('text/plain');
    if (!text) return;
    e.preventDefault();

    const lines = text
      .replace(/\r\n/g, '\n')
      .replace(/\r/g, '\n')
      .split('\n')
      .filter((line, idx, arr) => !(idx === arr.length - 1 && line === ''));

    const updates = [];
    lines.forEach((line, rOffset) => {
      const targetRow = selected.row + rOffset;
      if (targetRow >= expenseItems.length) return;
      const cols = line.split('\t');
      cols.forEach((cellVal, cOffset) => {
        const targetMemberIdx = selected.col - 2 + cOffset;
        if (targetMemberIdx < 0 || targetMemberIdx >= members.length) return;
        const parsed = parseAmount(cellVal);
        if (parsed === null) return;
        updates.push({
          expense_item_id: expenseItems[targetRow].id,
          member_id: members[targetMemberIdx].id,
          amount: parsed,
        });
      });
    });

    if (updates.length > 0) {
      onBatchUpdateExpenseCells(updates);
    }
  }

  async function handleQuickAddExpense(e) {
    e.preventDefault();
    if (!newName.trim() || isLocked) return;
    setAdding(true);
    try {
      await onAddExpenseItem({
        name: newName.trim(),
        totalToSplit: newSplitTotal ? Number(newSplitTotal) : undefined,
      });
      setNewName('');
      setNewSplitTotal('');
    } finally {
      setAdding(false);
    }
  }

  function handleExportCsv() {
    const header = ['Expense Item', ...members.map((m) => m.name), 'Row Total'];
    const body = expenseItems.map((item, idx) => [
      item.name,
      ...members.map((m) => expenseCells[`${item.id}:${m.id}`] || 0),
      rowTotals[idx],
    ]);
    const totalRow = ['Total Expense', ...memberTotals, grandTotal];
    downloadCsv(
      `expenses-${month.year}-${String(month.month).padStart(2, '0')}.csv`,
      [header, ...body, totalRow]
    );
  }

  const activeItem = expenseItems[selected.row];
  const activeContext = !activeItem
    ? 'No row selected'
    : selected.col === 0
      ? `${activeItem.name} · Item Name`
      : selected.col === 1
        ? `${activeItem.name} · Enter total to split equally`
        : `${activeItem.name} · ${members[selected.col - 2]?.name || ''}`;

  const activeCellRef = activeItem
    ? `${colIndexToLetter(selected.col)}${selected.row + 1}`
    : '—';

  return (
    <div className="sheet-container">
      {/* Spreadsheet Toolbar */}
      <div className="sheet-toolbar">
        <div className="sheet-toolbar-group">
          <span className="sheet-title-badge">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
              <rect x="3" y="3" width="18" height="18" rx="2" />
              <line x1="3" y1="9" x2="21" y2="9" />
              <line x1="3" y1="15" x2="21" y2="15" />
              <line x1="9" y1="3" x2="9" y2="21" />
            </svg>
            Expense Sheet
          </span>
          <span className="sheet-divider" />

          {!isLocked && (
            <form
              onSubmit={handleQuickAddExpense}
              style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}
            >
              <input
                className="input input-sm"
                style={{ width: 170 }}
                placeholder="New expense (e.g. WiFi)"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
              />
              <input
                className="input input-sm"
                style={{ width: 135 }}
                type="number"
                min="0"
                step="any"
                placeholder="Split total (optional)"
                value={newSplitTotal}
                onChange={(e) => setNewSplitTotal(e.target.value)}
              />
              <button
                type="submit"
                className="btn btn-sm btn-primary"
                disabled={adding || !newName.trim()}
              >
                + Add Row
              </button>
            </form>
          )}
        </div>

        <div className="sheet-toolbar-group">
          {!isLocked && (
            <button className="btn btn-sm" onClick={onQuickAddMember}>
              + Member
            </button>
          )}
          <button
            className="btn btn-sm"
            onClick={handleExportCsv}
            disabled={expenseItems.length === 0}
          >
            Export CSV
          </button>
        </div>
      </div>

      {/* Formula Bar */}
      <div className="formula-bar">
        <div className="formula-ref">{activeCellRef}</div>
        <div className="formula-fx">fx</div>
        <div className="formula-context" title={activeContext}>
          {activeContext}
        </div>
        <input
          className="formula-input"
          type="text"
          value={formulaText}
          disabled={isLocked || !activeItem}
          placeholder={
            selected.col === 1
              ? 'Type total bill amount to divide equally among all members'
              : 'Type value and press Enter'
          }
          onChange={(e) => {
            setFormulaDraft(e.target.value);
            if (editing) {
              setEditing({ ...editing, value: e.target.value });
            }
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              commitValue(selected.row, selected.col, formulaText);
              setFormulaDraft(null);
              setEditing(null);
              setSelected(clampCell(selected.row + 1, selected.col));
              viewportRef.current?.focus();
            } else if (e.key === 'Escape') {
              setFormulaDraft(null);
              setEditing(null);
              viewportRef.current?.focus();
            }
          }}
          onBlur={() => {
            if (!editing && activeItem && formulaDraft !== null) {
              commitValue(selected.row, selected.col, formulaDraft);
            }
            setFormulaDraft(null);
          }}
        />
      </div>

      {/* Grid or Empty State */}
      {members.length === 0 ? (
        <div className="empty-inline">
          <h3 style={{ margin: '0 0 6px' }}>No members added yet</h3>
          <p style={{ margin: '0 0 14px' }}>
            Add mess members first so expense rows can be split or assigned per member.
          </p>
          {!isLocked && (
            <button className="btn btn-primary" onClick={onQuickAddMember}>
              + Add Member
            </button>
          )}
        </div>
      ) : expenseItems.length === 0 ? (
        <div className="empty-inline">
          <h3 style={{ margin: '0 0 6px' }}>No expense rows yet</h3>
          <p style={{ margin: '0 0 14px' }}>
            Add your first shared expense above (like House Rent, Electricity, Gas, WiFi, or Maid).
          </p>
          {!isLocked && (
            <div style={{ display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap' }}>
              {['House Rent', 'Electricity', 'Gas', 'WiFi', 'Maid (Bua)'].map((preset) => (
                <button
                  key={preset}
                  className="btn btn-sm"
                  onClick={() => onAddExpenseItem({ name: preset })}
                >
                  + {preset}
                </button>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div
          ref={viewportRef}
          className="sheet-viewport"
          tabIndex={0}
          onKeyDown={handleViewportKeyDown}
          onPaste={handlePaste}
        >
          <table className="sheet-table">
            <thead>
              <tr className="col-letter-row">
                <th className="sticky-col-0" />
                <th
                  className={`sticky-col-1 ${selected.col === 0 ? 'active-col-header' : ''}`}
                >
                  A
                </th>
                <th className={selected.col === 1 ? 'active-col-header' : ''}>B</th>
                {members.map((m, idx) => (
                  <th
                    key={m.id}
                    className={selected.col === idx + 2 ? 'active-col-header' : ''}
                  >
                    {colIndexToLetter(idx + 2)}
                  </th>
                ))}
                <th>{colIndexToLetter(members.length + 2)}</th>
                {!isLocked && <th style={{ width: 52 }} />}
              </tr>

              <tr className="col-header-row">
                <th className="sticky-col-0">#</th>
                <th
                  className={`sticky-col-1 ${selected.col === 0 ? 'active-col-header' : ''}`}
                  style={{ textAlign: 'left' }}
                >
                  Expense Item
                </th>
                <th
                  className={selected.col === 1 ? 'active-col-header' : ''}
                  title="Type a total amount here to split equally across all members"
                >
                  Split Equally
                </th>
                {members.map((m, idx) => (
                  <th
                    key={m.id}
                    className={selected.col === idx + 2 ? 'active-col-header' : ''}
                    title={m.name}
                  >
                    {m.name}
                  </th>
                ))}
                <th>Row Total</th>
                {!isLocked && <th style={{ width: 52 }}>Del</th>}
              </tr>
            </thead>

            <tbody>
              {expenseItems.map((item, rIdx) => {
                const isRowActive = selected.row === rIdx;

                return (
                  <tr key={item.id}>
                    <td
                      className={`sticky-col-0 ${isRowActive ? 'active-row-header' : ''}`}
                      onClick={() => {
                        setSelected({ row: rIdx, col: selected.col });
                        viewportRef.current?.focus();
                      }}
                    >
                      {rIdx + 1}
                    </td>

                    {/* Col 0: Editable Expense Item Name */}
                    <td
                      className={`sticky-col-1 sheet-cell sheet-cell-text ${
                        editing && editing.row === rIdx && editing.col === 0
                          ? 'editing'
                          : selected.row === rIdx && selected.col === 0
                            ? 'selected'
                            : ''
                      }`}
                      onMouseDown={(e) => {
                        if (editing && editing.row === rIdx && editing.col === 0) return;
                        e.preventDefault();
                        if (editing) {
                          commitValue(editing.row, editing.col, editing.value);
                          setEditing(null);
                        }
                        setSelected({ row: rIdx, col: 0 });
                        viewportRef.current?.focus();
                      }}
                      onDoubleClick={() => startEdit(rIdx, 0)}
                    >
                      {editing && editing.row === rIdx && editing.col === 0 ? (
                        <input
                          autoFocus
                          onFocus={(e) => {
                            const len = e.target.value.length;
                            e.target.setSelectionRange(len, len);
                          }}
                          className="sheet-cell-input"
                          type="text"
                          value={editing.value}
                          onChange={(e) =>
                            setEditing({ ...editing, value: e.target.value })
                          }
                          onKeyDown={handleCellInputKeyDown}
                          onBlur={() => finishEdit()}
                        />
                      ) : (
                        <div className="sheet-cell-value">{item.name}</div>
                      )}
                    </td>

                    {/* Col 1: Split Equally Cell */}
                    <td
                      className={`sheet-cell ${
                        editing && editing.row === rIdx && editing.col === 1
                          ? 'editing'
                          : selected.row === rIdx && selected.col === 1
                            ? 'selected'
                            : ''
                      }`}
                      style={{ background: '#f4f8ff' }}
                      title="Type a total amount and press Enter to divide equally across all members"
                      onMouseDown={(e) => {
                        if (editing && editing.row === rIdx && editing.col === 1) return;
                        e.preventDefault();
                        if (editing) {
                          commitValue(editing.row, editing.col, editing.value);
                          setEditing(null);
                        }
                        setSelected({ row: rIdx, col: 1 });
                        viewportRef.current?.focus();
                      }}
                      onDoubleClick={() => startEdit(rIdx, 1)}
                    >
                      {editing && editing.row === rIdx && editing.col === 1 ? (
                        <input
                          autoFocus
                          onFocus={(e) => {
                            const len = e.target.value.length;
                            e.target.setSelectionRange(len, len);
                          }}
                          className="sheet-cell-input"
                          type="text"
                          inputMode="decimal"
                          placeholder="Total..."
                          value={editing.value}
                          onChange={(e) =>
                            setEditing({ ...editing, value: e.target.value })
                          }
                          onKeyDown={handleCellInputKeyDown}
                          onBlur={() => finishEdit()}
                        />
                      ) : (
                        <div
                          className="sheet-cell-value"
                          style={{ color: 'var(--blue)', fontSize: 12 }}
                        >
                          {rowTotals[rIdx] > 0
                            ? `÷ ${formatMoney(rowTotals[rIdx])}`
                            : 'Split…'}
                        </div>
                      )}
                    </td>

                    {/* Col 2+: Per-Member Editable Expense Cells */}
                    {members.map((m, mIdx) => {
                      const col = mIdx + 2;
                      const val = Number(expenseCells[`${item.id}:${m.id}`] || 0);
                      const isSelected =
                        selected.row === rIdx && selected.col === col;
                      const isEditingCell =
                        editing && editing.row === rIdx && editing.col === col;

                      return (
                        <td
                          key={m.id}
                          className={`sheet-cell ${
                            isEditingCell
                              ? 'editing'
                              : isSelected
                                ? 'selected'
                                : ''
                          }`}
                          onMouseDown={(e) => {
                            if (isEditingCell) return;
                            e.preventDefault();
                            if (editing) {
                              commitValue(editing.row, editing.col, editing.value);
                              setEditing(null);
                            }
                            setSelected({ row: rIdx, col });
                            viewportRef.current?.focus();
                          }}
                          onDoubleClick={() => startEdit(rIdx, col)}
                        >
                          {isEditingCell ? (
                            <input
                              autoFocus
                              onFocus={(e) => {
                                const len = e.target.value.length;
                                e.target.setSelectionRange(len, len);
                              }}
                              className="sheet-cell-input"
                              type="text"
                              inputMode="decimal"
                              value={editing.value}
                              onChange={(e) =>
                                setEditing({ ...editing, value: e.target.value })
                              }
                              onKeyDown={handleCellInputKeyDown}
                              onBlur={() => finishEdit()}
                            />
                          ) : (
                            <div
                              className={`sheet-cell-value ${val === 0 ? 'zero' : ''}`}
                            >
                              {val === 0 ? '·' : formatMoney(val)}
                            </div>
                          )}
                        </td>
                      );
                    })}

                    <td className="sheet-total-col">
                      {formatCurrency(rowTotals[rIdx])}
                    </td>

                    {!isLocked && (
                      <td style={{ textAlign: 'center', background: '#fff' }}>
                        <button
                          className="btn btn-xs btn-ghost"
                          style={{ color: 'var(--red)' }}
                          title={`Delete "${item.name}"`}
                          onClick={() => onDeleteExpenseItem(item.id, item.name)}
                        >
                          ✕
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>

            <tfoot>
              <tr className="sheet-footer-row">
                <td className="sticky-col-0">Σ</td>
                <td
                  className="sticky-col-1"
                  style={{ textAlign: 'left', paddingLeft: 10 }}
                >
                  Total Shared Expense
                </td>
                <td className="num">—</td>
                {memberTotals.map((total, idx) => (
                  <td key={members[idx].id} className="num">
                    {formatCurrency(total)}
                  </td>
                ))}
                <td className="num">{formatCurrency(grandTotal)}</td>
                {!isLocked && <td />}
              </tr>
            </tfoot>
          </table>
        </div>
      )}

      {/* Sheet Status Bar */}
      <div className="sheet-statusbar">
        <div>
          Tip: Enter a bill in <strong>Split Equally</strong> (Col B) to divide it evenly, or
          click any member cell to set custom amounts (e.g., different room rents). Supports{' '}
          <span className="kbd">↑↓←→</span>, <span className="kbd">Tab</span>, and{' '}
          <span className="kbd">Ctrl+V</span>.
        </div>
        <div className="sheet-statusbar-stats">
          <span>
            Items: <strong>{expenseItems.length}</strong>
          </span>
          <span>
            Grand Total: <strong>{formatCurrency(grandTotal)}</strong>
          </span>
        </div>
      </div>
    </div>
  );
}
