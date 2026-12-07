import { useMemo, useRef, useState } from 'react';
import {
  colIndexToLetter,
  downloadCsv,
  formatCurrency,
  formatMeal,
  getDayLabel,
  round2,
} from '../utils/format';

export default function DailyMealSheet({
  month,
  daysInMonth,
  members,
  meals,
  mealRate,
  isLocked,
  onBatchUpdateMeals,
  onQuickAddMember,
}) {
  const [rawSelected, setSelected] = useState({ row: 0, col: 0 });
  const [editing, setEditing] = useState(null); // { row, col, value }
  const [fillValue, setFillValue] = useState('2');
  const [formulaDraft, setFormulaDraft] = useState(null);
  const [today] = useState(() => {
    const d = new Date();
    return { year: d.getFullYear(), month: d.getMonth() + 1, day: d.getDate() };
  });

  const viewportRef = useRef(null);

  const isCurrentMonth =
    today.year === month.year && today.month === month.month;
  const todayDay = isCurrentMonth ? today.day : -1;

  const days = useMemo(
    () => Array.from({ length: daysInMonth }, (_, i) => i + 1),
    [daysInMonth]
  );

  const selected = {
    row: Math.max(0, Math.min(daysInMonth - 1, rawSelected.row)),
    col:
      members.length > 0
        ? Math.max(0, Math.min(members.length - 1, rawSelected.col))
        : 0,
  };

  const selectedCellRaw = (() => {
    if (members.length === 0) return '';
    const day = selected.row + 1;
    const member = members[selected.col];
    if (!member) return '';
    const val = meals[`${day}:${member.id}`];
    return val ? String(val) : '';
  })();

  const formulaText =
    formulaDraft !== null
      ? formulaDraft
      : editing
        ? editing.value
        : selectedCellRaw;

  const rowTotals = useMemo(() => {
    return days.map((day) => {
      let sum = 0;
      for (const m of members) {
        sum += Number(meals[`${day}:${m.id}`] || 0);
      }
      return round2(sum);
    });
  }, [days, members, meals]);

  const memberTotals = useMemo(() => {
    return members.map((m) => {
      let sum = 0;
      for (const day of days) {
        sum += Number(meals[`${day}:${m.id}`] || 0);
      }
      return round2(sum);
    });
  }, [days, members, meals]);

  const grandTotalMeals = useMemo(
    () => round2(memberTotals.reduce((acc, n) => acc + n, 0)),
    [memberTotals]
  );

  function clampCell(row, col) {
    return {
      row: Math.max(0, Math.min(daysInMonth - 1, row)),
      col: Math.max(0, Math.min(members.length - 1, col)),
    };
  }

  function parseMealValue(raw) {
    const trimmed = String(raw ?? '').trim();
    if (trimmed === '') return 0;
    const num = Number(trimmed);
    if (!Number.isFinite(num) || num < 0) return null;
    return round2(num);
  }

  function commitValue(row, col, rawVal) {
    if (isLocked || !members[col]) return;
    const parsed = parseMealValue(rawVal);
    if (parsed === null) return;
    const day = row + 1;
    const memberId = members[col].id;
    const current = Number(meals[`${day}:${memberId}`] || 0);
    if (current === parsed) return;
    onBatchUpdateMeals([{ member_id: memberId, day, meal_count: parsed }]);
  }

  function startEdit(row, col, initialValue) {
    if (isLocked || !members[col]) return;
    const day = row + 1;
    const memberId = members[col].id;
    const existing = meals[`${day}:${memberId}`];
    const startVal =
      initialValue !== undefined
        ? initialValue
        : existing
          ? String(existing)
          : '';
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
    if (members.length === 0) return;
    if (editing) return; // handled by cell input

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
      if (nextCol >= members.length) {
        setSelected(clampCell(row + 1, 0));
      } else if (nextCol < 0) {
        setSelected(clampCell(row - 1, members.length - 1));
      } else {
        setSelected({ row, col: nextCol });
      }
    } else if (e.key === 'Enter' || e.key === 'F2') {
      e.preventDefault();
      startEdit(row, col);
    } else if (e.key === 'Backspace' || e.key === 'Delete') {
      e.preventDefault();
      commitValue(row, col, '0');
    } else if (
      !e.ctrlKey &&
      !e.metaKey &&
      !e.altKey &&
      /^[0-9.]$/.test(e.key)
    ) {
      e.preventDefault();
      startEdit(row, col, e.key);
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
    if (isLocked || editing || members.length === 0) return;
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
      if (targetRow >= daysInMonth) return;
      const cols = line.split('\t');
      cols.forEach((cellVal, cOffset) => {
        const targetCol = selected.col + cOffset;
        if (targetCol >= members.length) return;
        const parsed = parseMealValue(cellVal);
        if (parsed === null) return;
        updates.push({
          member_id: members[targetCol].id,
          day: targetRow + 1,
          meal_count: parsed,
        });
      });
    });

    if (updates.length > 0) {
      onBatchUpdateMeals(updates);
    }
  }

  function handleFillSelectedDay() {
    if (isLocked || members.length === 0) return;
    const parsed = parseMealValue(fillValue);
    if (parsed === null) return;
    const day = selected.row + 1;
    const updates = members.map((m) => ({
      member_id: m.id,
      day,
      meal_count: parsed,
    }));
    onBatchUpdateMeals(updates);
  }

  function handleClearSelectedDay() {
    if (isLocked || members.length === 0) return;
    const day = selected.row + 1;
    const updates = members.map((m) => ({
      member_id: m.id,
      day,
      meal_count: 0,
    }));
    onBatchUpdateMeals(updates);
  }

  function handleExportCsv() {
    const header = ['Day', ...members.map((m) => m.name), 'Day Total'];
    const body = days.map((day, idx) => [
      `${day} (${getDayLabel(month.year, month.month, day).weekday})`,
      ...members.map((m) => meals[`${day}:${m.id}`] || 0),
      rowTotals[idx],
    ]);
    const totalRow = ['Total Meals', ...memberTotals, grandTotalMeals];
    const costRow = [
      'Meal Cost',
      ...memberTotals.map((t) => round2(t * mealRate)),
      round2(grandTotalMeals * mealRate),
    ];
    downloadCsv(
      `daily-meals-${month.year}-${String(month.month).padStart(2, '0')}.csv`,
      [header, ...body, totalRow, costRow]
    );
  }

  const activeMember = members[selected.col];
  const activeDay = selected.row + 1;
  const activeCellRef = activeMember
    ? `${colIndexToLetter(selected.col + 1)}${activeDay}`
    : '—';

  if (members.length === 0) {
    return (
      <div className="card">
        <div className="empty-inline">
          <h3 style={{ margin: '0 0 6px' }}>No members added yet</h3>
          <p style={{ margin: '0 0 14px' }}>
            Add mess members first to start recording daily meals in the spreadsheet.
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
              <line x1="15" y1="3" x2="15" y2="21" />
            </svg>
            Daily Meal Sheet
          </span>
          <span className="sheet-divider" />
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span style={{ fontSize: 12, color: 'var(--text-secondary)', fontWeight: 500 }}>
              Day {activeDay}:
            </span>
            <select
              className="select input-sm"
              style={{ width: 68 }}
              value={fillValue}
              onChange={(e) => setFillValue(e.target.value)}
              disabled={isLocked}
              aria-label="Fill meal count"
            >
              <option value="0.5">0.5</option>
              <option value="1">1</option>
              <option value="1.5">1.5</option>
              <option value="2">2</option>
              <option value="2.5">2.5</option>
              <option value="3">3</option>
            </select>
            <button
              className="btn btn-sm"
              onClick={handleFillSelectedDay}
              disabled={isLocked}
              title={`Fill all members on Day ${activeDay} with ${fillValue}`}
            >
              Fill Row
            </button>
            <button
              className="btn btn-sm btn-ghost"
              onClick={handleClearSelectedDay}
              disabled={isLocked}
              title={`Clear Day ${activeDay}`}
            >
              Clear Row
            </button>
          </div>
        </div>

        <div className="sheet-toolbar-group">
          {!isLocked && (
            <button className="btn btn-sm" onClick={onQuickAddMember}>
              + Member
            </button>
          )}
          <button className="btn btn-sm" onClick={handleExportCsv}>
            Export CSV
          </button>
        </div>
      </div>

      {/* Formula Bar */}
      <div className="formula-bar">
        <div className="formula-ref">{activeCellRef}</div>
        <div className="formula-fx">fx</div>
        <div className="formula-context">
          Day {activeDay} ({getDayLabel(month.year, month.month, activeDay).weekday}) ·{' '}
          {activeMember?.name}
        </div>
        <input
          className="formula-input"
          type="text"
          inputMode="decimal"
          value={formulaText}
          disabled={isLocked}
          placeholder="Type meal count (e.g. 0.5, 1, 2) and press Enter"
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
            if (!editing && formulaDraft !== null) {
              commitValue(selected.row, selected.col, formulaDraft);
            }
            setFormulaDraft(null);
          }}
        />
      </div>

      {/* Spreadsheet Grid */}
      <div
        ref={viewportRef}
        className="sheet-viewport"
        tabIndex={0}
        onKeyDown={handleViewportKeyDown}
        onPaste={handlePaste}
      >
        <table className="sheet-table">
          <thead>
            {/* Column Letters Row */}
            <tr className="col-letter-row">
              <th className="sticky-col-0" />
              <th className="sticky-col-1">A</th>
              {members.map((m, cIdx) => (
                <th
                  key={m.id}
                  className={selected.col === cIdx ? 'active-col-header' : ''}
                >
                  {colIndexToLetter(cIdx + 1)}
                </th>
              ))}
              <th>{colIndexToLetter(members.length + 1)}</th>
            </tr>

            {/* Column Names Row */}
            <tr className="col-header-row">
              <th className="sticky-col-0">#</th>
              <th className="sticky-col-1" style={{ textAlign: 'left' }}>
                Date
              </th>
              {members.map((m, cIdx) => (
                <th
                  key={m.id}
                  className={selected.col === cIdx ? 'active-col-header' : ''}
                  title={m.name}
                >
                  {m.name}
                </th>
              ))}
              <th>Day Total</th>
            </tr>
          </thead>

          <tbody>
            {days.map((day, rIdx) => {
              const { weekday, isWeekend } = getDayLabel(
                month.year,
                month.month,
                day
              );
              const isToday = day === todayDay;
              const isRowActive = selected.row === rIdx;

              return (
                <tr key={day}>
                  <td
                    className={`sticky-col-0 ${isRowActive ? 'active-row-header' : ''}`}
                    onClick={() => {
                      setSelected({ row: rIdx, col: selected.col });
                      viewportRef.current?.focus();
                    }}
                  >
                    {day}
                  </td>
                  <td
                    className="sticky-col-1"
                    onClick={() => {
                      setSelected({ row: rIdx, col: selected.col });
                      viewportRef.current?.focus();
                    }}
                  >
                    <div
                      className={`day-cell ${isToday ? 'today' : isWeekend ? 'weekend' : ''}`}
                    >
                      <span className="day-cell-num">
                        {String(day).padStart(2, '0')}{' '}
                        {new Date(month.year, month.month - 1, day).toLocaleDateString(
                          'en-US',
                          { month: 'short' }
                        )}
                      </span>
                      <span className="day-cell-wk">
                        {isToday ? 'Today' : weekday}
                      </span>
                    </div>
                  </td>

                  {members.map((m, cIdx) => {
                    const cellKey = `${day}:${m.id}`;
                    const rawVal = meals[cellKey] || 0;
                    const isSelected =
                      selected.row === rIdx && selected.col === cIdx;
                    const isEditingCell =
                      editing && editing.row === rIdx && editing.col === cIdx;

                    return (
                      <td
                        key={m.id}
                        className={`sheet-cell ${isWeekend ? 'weekend-row' : ''} ${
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
                          setSelected({ row: rIdx, col: cIdx });
                          viewportRef.current?.focus();
                        }}
                        onDoubleClick={() => startEdit(rIdx, cIdx)}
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
                            className={`sheet-cell-value ${rawVal === 0 ? 'zero' : ''}`}
                          >
                            {rawVal === 0 ? '·' : formatMeal(rawVal)}
                          </div>
                        )}
                      </td>
                    );
                  })}

                  <td className="sheet-total-col">
                    {rowTotals[rIdx] > 0 ? formatMeal(rowTotals[rIdx]) : '—'}
                  </td>
                </tr>
              );
            })}
          </tbody>

          <tfoot>
            <tr className="sheet-footer-row sheet-footer-row-stacked">
              <td className="sticky-col-0">Σ</td>
              <td className="sticky-col-1" style={{ textAlign: 'left', paddingLeft: 10 }}>
                Total Meals
              </td>
              {memberTotals.map((total, idx) => (
                <td key={members[idx].id} className="num">
                  {formatMeal(total) || '0'}
                </td>
              ))}
              <td className="num">{formatMeal(grandTotalMeals) || '0'}</td>
            </tr>
            <tr className="sheet-footer-secondary">
              <td className="sticky-col-0">৳</td>
              <td className="sticky-col-1" style={{ textAlign: 'left', paddingLeft: 10 }}>
                Meal Cost (@ {formatCurrency(mealRate)})
              </td>
              {memberTotals.map((total, idx) => (
                <td key={members[idx].id} className="num">
                  {formatCurrency(round2(total * mealRate))}
                </td>
              ))}
              <td className="num">
                {formatCurrency(round2(grandTotalMeals * mealRate))}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>

      {/* Sheet Status Bar */}
      <div className="sheet-statusbar">
        <div>
          Tip: Use <span className="kbd">↑↓←→</span> or <span className="kbd">Tab</span> to move,
          type directly to edit, <span className="kbd">Del</span> to clear, or{' '}
          <span className="kbd">Ctrl+V</span> to paste from Google Sheets/Excel.
        </div>
        <div className="sheet-statusbar-stats">
          <span>
            Total Meals: <strong>{formatMeal(grandTotalMeals) || '0'}</strong>
          </span>
          <span>
            Meal Rate: <strong>{formatCurrency(mealRate)}</strong>
          </span>
        </div>
      </div>
    </div>
  );
}
