import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  api,
  clearAuthToken,
  getAuthToken,
  setAuthToken,
  setUnauthorizedHandler,
} from './api';
import AuthScreen from './components/AuthScreen';
import BazarTab from './components/BazarTab';
import DailyMealSheet from './components/DailyMealSheet';
import DepositsTab from './components/DepositsTab';
import ExpenseSheet from './components/ExpenseSheet';
import NewMonthModal from './components/NewMonthModal';
import OverviewTab from './components/OverviewTab';
import QuickAddMemberModal from './components/QuickAddMemberModal';
import { computeLiveSummary, formatCurrency, formatMeal } from './utils/format';

export default function App() {
  const [authUser, setAuthUser] = useState(null);
  const [authChecking, setAuthChecking] = useState(() => Boolean(getAuthToken()));
  const [months, setMonths] = useState([]);
  const [activeMonthId, setActiveMonthId] = useState(null);
  const [monthData, setMonthData] = useState(null);
  const [activeTab, setActiveTab] = useState('overview');
  const [loading, setLoading] = useState(false);
  const [saveState, setSaveState] = useState('saved'); // 'saved' | 'saving' | 'error'
  const [showNewMonthModal, setShowNewMonthModal] = useState(false);
  const [showQuickMemberModal, setShowQuickMemberModal] = useState(false);
  const [toast, setToast] = useState(null);

  // Batch queues for rapid spreadsheet editing without race conditions
  const pendingMealsRef = useRef(new Map());
  const mealFlushTimerRef = useRef(null);
  const mealSeqRef = useRef(0);

  const pendingExpenseCellsRef = useRef(new Map());
  const expenseFlushTimerRef = useRef(null);
  const expenseSeqRef = useRef(0);

  const toastTimerRef = useRef(null);

  const showToast = useCallback((message, type = 'info') => {
    setToast({ message, type });
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 3200);
  }, []);

  const refreshMonthsList = useCallback(async () => {
    const res = await api.listMonths();
    setMonths(res.months);
    return res.months;
  }, []);

  const loadMonth = useCallback(
    async (monthId) => {
      if (!monthId) {
        setMonthData(null);
        return;
      }
      setLoading(true);
      try {
        const payload = await api.getMonthData(monthId);
        setMonthData(payload);
        setActiveMonthId(monthId);
      } catch (err) {
        showToast(err.message, 'error');
      } finally {
        setLoading(false);
      }
    },
    [showToast]
  );

  const resetWorkspace = useCallback(() => {
    if (mealFlushTimerRef.current) clearTimeout(mealFlushTimerRef.current);
    if (expenseFlushTimerRef.current) clearTimeout(expenseFlushTimerRef.current);
    pendingMealsRef.current.clear();
    pendingExpenseCellsRef.current.clear();
    setMonths([]);
    setActiveMonthId(null);
    setMonthData(null);
    setActiveTab('overview');
    setShowNewMonthModal(false);
    setShowQuickMemberModal(false);
    setSaveState('saved');
  }, []);

  const handleLogout = useCallback(
    (message = 'Signed out.') => {
      clearAuthToken();
      setAuthUser(null);
      resetWorkspace();
      if (message) showToast(message);
    },
    [resetWorkspace, showToast]
  );

  const handleAuthSuccess = useCallback(
    ({ token, user }) => {
      setAuthToken(token);
      setAuthUser(user);
      showToast(`Welcome, ${user.name}!`);
    },
    [showToast]
  );

  // Wire global 401 handler
  useEffect(() => {
    setUnauthorizedHandler((msg) => {
      setAuthUser(null);
      resetWorkspace();
      showToast(msg || 'Session expired. Please sign in again.', 'error');
    });
    return () => setUnauthorizedHandler(null);
  }, [resetWorkspace, showToast]);

  // Verify stored JWT on startup
  useEffect(() => {
    const token = getAuthToken();
    if (!token) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await api.me();
        if (!cancelled) {
          setAuthUser(res.user);
        }
      } catch {
        clearAuthToken();
        if (!cancelled) {
          setAuthUser(null);
        }
      } finally {
        if (!cancelled) {
          setAuthChecking(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Load user's months once authenticated
  useEffect(() => {
    if (!authUser) return;
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        const list = await refreshMonthsList();
        if (!cancelled && list.length > 0) {
          const payload = await api.getMonthData(list[0].id);
          if (!cancelled) {
            setMonthData(payload);
            setActiveMonthId(list[0].id);
          }
        }
      } catch (err) {
        if (!cancelled) {
          showToast(err.message, 'error');
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [authUser, refreshMonthsList, showToast]);

  // Cleanup timers on unmount
  useEffect(() => {
    return () => {
      if (mealFlushTimerRef.current) clearTimeout(mealFlushTimerRef.current);
      if (expenseFlushTimerRef.current) clearTimeout(expenseFlushTimerRef.current);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  const liveSummary = useMemo(
    () => computeLiveSummary(monthData) || monthData?.summary,
    [monthData]
  );

  const isLocked = monthData?.month?.status === 'closed';

  async function runMutation(fn, successMsg = null) {
    setSaveState('saving');
    try {
      const payload = await fn();
      if (payload?.month) {
        setMonthData(payload);
        setActiveMonthId(payload.month.id);
      }
      await refreshMonthsList();
      setSaveState('saved');
      if (successMsg) showToast(successMsg);
      return payload;
    } catch (err) {
      setSaveState('error');
      showToast(err.message, 'error');
      throw err;
    }
  }

  // Month actions
  async function handleCreateMonth(body) {
    await runMutation(() => api.createMonth(body), 'New month calculation opened.');
    setActiveTab('overview');
  }

  async function handleSeedDemo() {
    await runMutation(() => api.seedDemoMonth(), 'Sample month loaded!');
    setActiveTab('overview');
  }

  async function handleToggleLock() {
    if (!monthData) return;
    const nextStatus = isLocked ? 'open' : 'closed';
    await runMutation(
      () => api.updateMonth(monthData.month.id, { status: nextStatus }),
      nextStatus === 'closed'
        ? `${monthData.month.title} is now locked.`
        : `${monthData.month.title} unlocked for editing.`
    );
  }

  async function handleDeleteMonth() {
    if (!monthData) return;
    const confirmed = window.confirm(
      `Delete "${monthData.month.title}" and all its members, meals, deposits, bazar, and expenses? This cannot be undone.`
    );
    if (!confirmed) return;

    setSaveState('saving');
    try {
      await api.deleteMonth(monthData.month.id);
      const list = await refreshMonthsList();
      if (list.length > 0) {
        const payload = await api.getMonthData(list[0].id);
        setMonthData(payload);
        setActiveMonthId(list[0].id);
      } else {
        setMonthData(null);
        setActiveMonthId(null);
      }
      setSaveState('saved');
      showToast('Month deleted.');
    } catch (err) {
      setSaveState('error');
      showToast(err.message, 'error');
    }
  }

  // Member actions
  async function handleAddMember(name) {
    if (!activeMonthId) return;
    await runMutation(() => api.addMember(activeMonthId, name), `Added ${name}`);
  }

  async function handleRenameMember(memberId, name) {
    if (!activeMonthId) return;
    await runMutation(
      () => api.renameMember(activeMonthId, memberId, name),
      'Member updated'
    );
  }

  async function handleDeleteMember(memberId, name) {
    if (!activeMonthId) return;
    const confirmed = window.confirm(
      `Remove "${name}" from ${monthData.month.title}? Their meals, deposits, and expense shares in this month will also be removed.`
    );
    if (!confirmed) return;
    await runMutation(
      () => api.deleteMember(activeMonthId, memberId),
      `Removed ${name}`
    );
  }

  // Deposit actions
  async function handleAddDeposit(body) {
    await runMutation(() => api.addDeposit(activeMonthId, body), 'Deposit added');
  }

  async function handleUpdateDeposit(id, body) {
    await runMutation(() => api.updateDeposit(activeMonthId, id, body), 'Deposit updated');
  }

  async function handleDeleteDeposit(id) {
    if (!window.confirm('Delete this deposit entry?')) return;
    await runMutation(() => api.deleteDeposit(activeMonthId, id), 'Deposit deleted');
  }

  // Bazar actions
  async function handleAddBazar(body) {
    await runMutation(() => api.addBazar(activeMonthId, body), 'Bazar entry added');
  }

  async function handleUpdateBazar(id, body) {
    await runMutation(() => api.updateBazar(activeMonthId, id, body), 'Bazar entry updated');
  }

  async function handleDeleteBazar(id) {
    if (!window.confirm('Delete this bazar entry?')) return;
    await runMutation(() => api.deleteBazar(activeMonthId, id), 'Bazar entry deleted');
  }

  // Daily Meal Sheet optimistic batch update
  const handleBatchUpdateMeals = useCallback(
    (entries) => {
      if (!activeMonthId || entries.length === 0) return;
      const targetMonthId = activeMonthId;

      // 1. Optimistic update for instant spreadsheet feel
      setMonthData((prev) => {
        if (!prev || prev.month.id !== targetMonthId) return prev;
        const nextMeals = { ...prev.meals };
        for (const e of entries) {
          const key = `${e.day}:${e.member_id}`;
          if (!e.meal_count || e.meal_count <= 0) {
            delete nextMeals[key];
          } else {
            nextMeals[key] = e.meal_count;
          }
        }
        return { ...prev, meals: nextMeals };
      });

      // 2. Queue entries for debounced batch flush
      for (const e of entries) {
        pendingMealsRef.current.set(`${e.day}:${e.member_id}`, e);
      }

      const seq = ++mealSeqRef.current;
      setSaveState('saving');

      if (mealFlushTimerRef.current) clearTimeout(mealFlushTimerRef.current);
      mealFlushTimerRef.current = setTimeout(async () => {
        const batch = Array.from(pendingMealsRef.current.values());
        pendingMealsRef.current.clear();
        if (batch.length === 0) return;

        try {
          const payload = await api.batchUpdateMeals(targetMonthId, batch);
          if (seq === mealSeqRef.current) {
            setMonthData(payload);
            setSaveState('saved');
            refreshMonthsList().catch(() => {});
          }
        } catch (err) {
          setSaveState('error');
          showToast(err.message, 'error');
        }
      }, 220);
    },
    [activeMonthId, refreshMonthsList, showToast]
  );

  // Expense Sheet actions
  async function handleAddExpenseItem(body) {
    await runMutation(() => api.addExpenseItem(activeMonthId, body), 'Expense row added');
  }

  async function handleUpdateExpenseItem(itemId, body) {
    await runMutation(() => api.updateExpenseItem(activeMonthId, itemId, body));
  }

  async function handleDeleteExpenseItem(itemId, name) {
    if (!window.confirm(`Delete expense row "${name}"?`)) return;
    await runMutation(
      () => api.deleteExpenseItem(activeMonthId, itemId),
      `Deleted "${name}"`
    );
  }

  const handleBatchUpdateExpenseCells = useCallback(
    (entries) => {
      if (!activeMonthId || entries.length === 0) return;
      const targetMonthId = activeMonthId;

      setMonthData((prev) => {
        if (!prev || prev.month.id !== targetMonthId) return prev;
        const nextCells = { ...prev.expenseCells };
        for (const e of entries) {
          const key = `${e.expense_item_id}:${e.member_id}`;
          if (!e.amount || e.amount <= 0) {
            delete nextCells[key];
          } else {
            nextCells[key] = e.amount;
          }
        }
        return { ...prev, expenseCells: nextCells };
      });

      for (const e of entries) {
        pendingExpenseCellsRef.current.set(
          `${e.expense_item_id}:${e.member_id}`,
          e
        );
      }

      const seq = ++expenseSeqRef.current;
      setSaveState('saving');

      if (expenseFlushTimerRef.current) clearTimeout(expenseFlushTimerRef.current);
      expenseFlushTimerRef.current = setTimeout(async () => {
        const batch = Array.from(pendingExpenseCellsRef.current.values());
        pendingExpenseCellsRef.current.clear();
        if (batch.length === 0) return;

        try {
          const payload = await api.batchUpdateExpenseCells(targetMonthId, batch);
          if (seq === expenseSeqRef.current) {
            setMonthData(payload);
            setSaveState('saved');
            refreshMonthsList().catch(() => {});
          }
        } catch (err) {
          setSaveState('error');
          showToast(err.message, 'error');
        }
      }, 220);
    },
    [activeMonthId, refreshMonthsList, showToast]
  );

  if (authChecking) {
    return (
      <div className="auth-shell">
        <div className="empty-inline">Checking session...</div>
      </div>
    );
  }

  if (!authUser) {
    return (
      <>
        <AuthScreen onAuthSuccess={handleAuthSuccess} />
        {toast && (
          <div className={`toast ${toast.type === 'error' ? 'error' : ''}`}>
            {toast.message}
          </div>
        )}
      </>
    );
  }

  return (
    <div className="app-shell">
      {/* Top Bar */}
      <header className="topbar">
        <div className="topbar-row">
          <div className="brand">
            <div className="brand-icon" aria-hidden="true">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                <rect x="3" y="3" width="18" height="18" rx="2" />
                <line x1="3" y1="9" x2="21" y2="9" />
                <line x1="3" y1="15" x2="21" y2="15" />
                <line x1="9" y1="3" x2="9" y2="21" />
              </svg>
            </div>
            <div>
              <div className="brand-title">MessSheet</div>
              <div className="brand-sub">Monthly Mess Calculation Admin</div>
            </div>
          </div>

          <div className="topbar-controls">
            {months.length > 0 && (
              <div className="month-select-wrap">
                <label htmlFor="month-select">Month</label>
                <select
                  id="month-select"
                  className="month-select"
                  value={activeMonthId || ''}
                  onChange={(e) => loadMonth(Number(e.target.value))}
                >
                  {months.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.title}
                      {m.status === 'closed' ? ' (Locked)' : ''}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <button
              className="btn btn-primary"
              onClick={() => setShowNewMonthModal(true)}
            >
              + New Month
            </button>

            {monthData && (
              <>
                <button
                  className="btn"
                  onClick={handleToggleLock}
                  title={isLocked ? 'Unlock month for editing' : 'Lock finalized month'}
                >
                  {isLocked ? 'Unlock Month' : 'Lock Month'}
                </button>
                <button
                  className="btn btn-ghost"
                  style={{ color: 'var(--red)' }}
                  onClick={handleDeleteMonth}
                  title="Delete this month calculation"
                >
                  Delete
                </button>
                <span className={`save-pill ${saveState}`}>
                  <span className="save-dot" />
                  {saveState === 'saving'
                    ? 'Saving...'
                    : saveState === 'error'
                      ? 'Save error'
                      : 'Saved'}
                </span>
              </>
            )}

            <div className="user-chip" title={authUser.email}>
              <span className="user-avatar">
                {authUser.name.charAt(0).toUpperCase()}
              </span>
              <span className="user-chip-name">{authUser.name}</span>
              <button
                className="btn btn-xs btn-ghost"
                onClick={() => handleLogout()}
                title="Sign out"
              >
                Sign out
              </button>
            </div>
          </div>
        </div>

        {/* Navigation Tabs */}
        {monthData && liveSummary && (
          <div className="tabbar-wrap">
            <nav className="tabbar" aria-label="Mess sections">
              <button
                className={`tab-btn ${activeTab === 'overview' ? 'active' : ''}`}
                onClick={() => setActiveTab('overview')}
              >
                Overview & Balance
                <span className="tab-badge">{monthData.members.length}</span>
              </button>

              <button
                className={`tab-btn ${activeTab === 'meals' ? 'active' : ''}`}
                onClick={() => setActiveTab('meals')}
              >
                Daily Meals
                <span className="sheet-tag">Sheet</span>
                <span className="tab-badge">
                  {formatMeal(liveSummary.totalMeals) || '0'}
                </span>
              </button>

              <button
                className={`tab-btn ${activeTab === 'expenses' ? 'active' : ''}`}
                onClick={() => setActiveTab('expenses')}
              >
                Expenses
                <span className="sheet-tag">Sheet</span>
                <span className="tab-badge">
                  {formatCurrency(liveSummary.totalExpense)}
                </span>
              </button>

              <button
                className={`tab-btn ${activeTab === 'deposits' ? 'active' : ''}`}
                onClick={() => setActiveTab('deposits')}
              >
                Deposits
                <span className="tab-badge">
                  {formatCurrency(liveSummary.totalDeposit)}
                </span>
              </button>

              <button
                className={`tab-btn ${activeTab === 'bazar' ? 'active' : ''}`}
                onClick={() => setActiveTab('bazar')}
              >
                Bazar
                <span className="tab-badge">
                  {formatCurrency(liveSummary.totalBazar)}
                </span>
              </button>
            </nav>
          </div>
        )}
      </header>

      {/* Main Content */}
      <main className="main-content">
        {loading && !monthData ? (
          <div className="empty-inline">Loading mess calculations...</div>
        ) : !monthData ? (
          <div className="empty-hero">
            <div className="empty-hero-icon">
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <rect x="3" y="4" width="18" height="18" rx="2" />
                <line x1="16" y1="2" x2="16" y2="6" />
                <line x1="8" y1="2" x2="8" y2="6" />
                <line x1="3" y1="10" x2="21" y2="10" />
              </svg>
            </div>
            <h2>Welcome to MessSheet</h2>
            <p>
              Open a monthly calculation to manage mess members, deposits, bazar,
              and track daily meals & shared expenses in a Google-Sheets-style grid.
            </p>
            <div className="empty-hero-actions">
              <button
                className="btn btn-primary"
                onClick={() => setShowNewMonthModal(true)}
              >
                + Open New Month
              </button>
              <button className="btn" onClick={handleSeedDemo}>
                Load Sample Month
              </button>
            </div>
          </div>
        ) : (
          <>
            {isLocked && (
              <div className="locked-banner">
                <span>
                  {monthData.month.title} is locked (read-only). Unlock it to make edits.
                </span>
                <button className="btn btn-xs" onClick={handleToggleLock}>
                  Unlock
                </button>
              </div>
            )}

            {activeTab === 'overview' && (
              <OverviewTab
                month={monthData.month}
                members={monthData.members}
                summary={liveSummary}
                isLocked={isLocked}
                onAddMember={handleAddMember}
                onRenameMember={handleRenameMember}
                onDeleteMember={handleDeleteMember}
                onNavigateTab={setActiveTab}
              />
            )}

            {activeTab === 'meals' && (
              <DailyMealSheet
                month={monthData.month}
                daysInMonth={monthData.daysInMonth}
                members={monthData.members}
                meals={monthData.meals}
                mealRate={liveSummary.mealRate}
                isLocked={isLocked}
                onBatchUpdateMeals={handleBatchUpdateMeals}
                onQuickAddMember={() => setShowQuickMemberModal(true)}
              />
            )}

            {activeTab === 'expenses' && (
              <ExpenseSheet
                month={monthData.month}
                members={monthData.members}
                expenseItems={monthData.expenseItems}
                expenseCells={monthData.expenseCells}
                isLocked={isLocked}
                onAddExpenseItem={handleAddExpenseItem}
                onUpdateExpenseItem={handleUpdateExpenseItem}
                onDeleteExpenseItem={handleDeleteExpenseItem}
                onBatchUpdateExpenseCells={handleBatchUpdateExpenseCells}
                onQuickAddMember={() => setShowQuickMemberModal(true)}
              />
            )}

            {activeTab === 'deposits' && (
              <DepositsTab
                key={monthData.month.id}
                month={monthData.month}
                members={monthData.members}
                deposits={monthData.deposits}
                isLocked={isLocked}
                onAddDeposit={handleAddDeposit}
                onUpdateDeposit={handleUpdateDeposit}
                onDeleteDeposit={handleDeleteDeposit}
                onQuickAddMember={() => setShowQuickMemberModal(true)}
              />
            )}

            {activeTab === 'bazar' && (
              <BazarTab
                key={monthData.month.id}
                month={monthData.month}
                members={monthData.members}
                bazars={monthData.bazars}
                totalMeals={liveSummary.totalMeals}
                mealRate={liveSummary.mealRate}
                isLocked={isLocked}
                onAddBazar={handleAddBazar}
                onUpdateBazar={handleUpdateBazar}
                onDeleteBazar={handleDeleteBazar}
              />
            )}
          </>
        )}
      </main>

      {/* Modals */}
      {showNewMonthModal && (
        <NewMonthModal
          months={months}
          onClose={() => setShowNewMonthModal(false)}
          onCreate={handleCreateMonth}
        />
      )}

      {showQuickMemberModal && (
        <QuickAddMemberModal
          onClose={() => setShowQuickMemberModal(false)}
          onAdd={handleAddMember}
        />
      )}

      {/* Toast */}
      {toast && (
        <div className={`toast ${toast.type === 'error' ? 'error' : ''}`}>
          {toast.message}
        </div>
      )}
    </div>
  );
}
