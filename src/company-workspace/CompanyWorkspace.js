import { useCallback, useEffect, useMemo, useState } from "react";
import {
  approveHrLoan,
  createCompanyUser,
  enrollCompanyEmployees,
  fetchCompanyPortal,
  loginCompanyStaff,
  rejectHrLoan,
  updateCompanyEmployee,
  updateCompanyUser,
} from "../api/company";
import "./CompanyWorkspace.css";

const SESSION_KEY = "loan-company-hr-session";
const emptyEmployee = {
  firstName: "",
  lastName: "",
  idNumber: "",
  dob: "",
  phone: "",
  department: "",
  jobTitle: "",
  eligibleAmount: "",
  interestRate: "",
};

const emptyStaff = {
  firstName: "",
  lastName: "",
  email: "",
  phone: "",
  password: "",
  role: "hr",
};

const EMPLOYEE_FIELDS = [
  ["firstName", "First name"],
  ["lastName", "Last name"],
  ["idNumber", "ID number"],
  ["dob", "Date of birth"],
  ["phone", "Phone"],
  ["department", "Department"],
  ["eligibleAmount", "Max amount"],
  ["interestRate", "Interest %"],
];

const STAFF_FIELDS = [
  ["firstName", "First name"],
  ["lastName", "Last name"],
  ["email", "Email"],
  ["phone", "Phone"],
  ["role", "Role"],
  ["password", "Password"],
];

const buildEmployeeForm = (company = {}, employee = null) => ({
  firstName: employee?.firstName || "",
  lastName: employee?.lastName || "",
  idNumber: employee?.idNumber || "",
  dob: employee?.dob || "",
  phone: employee?.phone || "",
  department: employee?.department || "",
  jobTitle: employee?.jobTitle || "",
  eligibleAmount:
    employee?.eligibleAmount || employee?.eligibleAmount === 0
      ? String(employee.eligibleAmount)
      : company?.defaultMaxAmount
      ? String(company.defaultMaxAmount)
      : "",
  interestRate:
    employee?.interestRate || employee?.interestRate === 0
      ? String(employee.interestRate)
      : String(company?.defaultInterestRate ?? 10),
});

const buildStaffForm = (user = null) => ({
  firstName: user?.firstName || "",
  lastName: user?.lastName || "",
  email: user?.email || "",
  phone: user?.phone || "",
  password: "",
  role: user?.role || "hr",
});

function HrModal({ title, children, onClose }) {
  return (
    <div className="hr-modal-backdrop" onClick={onClose}>
      <div className="hr-modal" onClick={(event) => event.stopPropagation()}>
        <div className="hr-modal-head">
          <h2>{title}</h2>
          <button type="button" className="hr-btn-ghost" onClick={onClose}>
            Close
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

const money = (value) =>
  Number(value || 0).toLocaleString(undefined, { maximumFractionDigits: 0 });

function Donut({ items = [] }) {
  const total = items.reduce((sum, item) => sum + Number(item.value || 0), 0) || 1;
  const radius = 42;
  const circ = 2 * Math.PI * radius;
  let offset = 0;

  return (
    <div>
      <svg viewBox="0 0 120 120" className="hr-chart-wrap">
        <g transform="translate(60,60)">
          {items.map((item) => {
            const value = Number(item.value || 0);
            const dash = (value / total) * circ;
            const circle = (
              <circle
                key={item.label}
                r={radius}
                fill="transparent"
                stroke={item.color}
                strokeWidth="16"
                strokeDasharray={`${dash} ${circ - dash}`}
                strokeDashoffset={-offset}
                transform="rotate(-90)"
              />
            );
            offset += dash;
            return circle;
          })}
        </g>
      </svg>
      <div className="hr-legend">
        {items.map((item) => (
          <div key={item.label}>
            <i style={{ background: item.color }} />
            {item.label}: {item.value}
          </div>
        ))}
      </div>
    </div>
  );
}

function Trend({ points = [] }) {
  const width = 520;
  const height = 220;
  const max = Math.max(...points.flatMap((item) => [item.disbursed, item.collected]), 1);
  const step = points.length > 1 ? width / (points.length - 1) : width;
  const toPoints = (key) =>
    points
      .map((item, index) => {
        const x = index * step;
        const y = height - (Number(item[key] || 0) / max) * (height - 16) - 8;
        return `${x},${y}`;
      })
      .join(" ");

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="hr-chart-wrap" preserveAspectRatio="none">
      <polyline fill="none" stroke="#2563eb" strokeWidth="4" points={toPoints("disbursed")} />
      <polyline fill="none" stroke="#10b981" strokeWidth="4" points={toPoints("collected")} />
    </svg>
  );
}

export default function CompanyWorkspace() {
  const [companyCode, setCompanyCode] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [tone, setTone] = useState("info");
  const [message, setMessage] = useState("");
  const [session, setSession] = useState(null);
  const [summary, setSummary] = useState(null);
  const [page, setPage] = useState("dashboard");
  const [employeeForm, setEmployeeForm] = useState(emptyEmployee);
  const [staffForm, setStaffForm] = useState(emptyStaff);
  const [query, setQuery] = useState("");
  const [userQuery, setUserQuery] = useState("");
  const [busyId, setBusyId] = useState("");
  const [employeeModal, setEmployeeModal] = useState(null);
  const [staffModal, setStaffModal] = useState(null);
  const [loanModal, setLoanModal] = useState(null);
  const [loanComment, setLoanComment] = useState("");
  const [employeeEditing, setEmployeeEditing] = useState(false);
  const [staffEditing, setStaffEditing] = useState(false);
  const [showStaffPassword, setShowStaffPassword] = useState(false);

  const staffId = session?.staff?.id || "";
  const notify = useCallback((nextTone, text) => {
    setTone(nextTone);
    setMessage(text);
  }, []);

  const loadSummary = useCallback(
    async (id) => {
      if (!id) return;
      const response = await fetchCompanyPortal(id);
      if (response.success === 0) {
        notify("error", response.message || "Could not load company workspace.");
        return;
      }
      setSummary(response.data);
    },
    [notify]
  );

  useEffect(() => {
    document.title = "SPEED CASH | Company workspace";
    try {
      const saved = JSON.parse(localStorage.getItem(SESSION_KEY) || "null");
      if (saved?.staff?.id) {
        setSession(saved);
        loadSummary(saved.staff.id);
      }
    } catch (error) {
      localStorage.removeItem(SESSION_KEY);
    }
  }, [loadSummary]);

  const handleLogin = async (event) => {
    event?.preventDefault?.();
    if (!companyCode.trim() || !email.trim() || !password) {
      notify("error", "Enter company code, email and password.");
      return;
    }
    setLoading(true);
    const response = await loginCompanyStaff({
      companyCode: companyCode.trim(),
      email,
      password,
    });
    setLoading(false);
    if (response.success === 0) {
      notify("error", response.message || "Login failed.");
      return;
    }
    setSession(response.data);
    localStorage.setItem(SESSION_KEY, JSON.stringify(response.data));
    notify("success", `Welcome ${response.data?.staff?.firstName || "HR"}.`);
    await loadSummary(response.data?.staff?.id);
  };

  const handleLogout = () => {
    localStorage.removeItem(SESSION_KEY);
    setSession(null);
    setSummary(null);
    setPassword("");
    setPage("dashboard");
    setMessage("");
    setTone("info");
  };

  const companyDefaults = () => summary?.company || session?.company || {};

  const openAddEmployee = () => {
    setEmployeeForm(buildEmployeeForm(companyDefaults()));
    setEmployeeEditing(true);
    setEmployeeModal("add");
  };

  const openEmployee = (employee) => {
    setEmployeeForm(buildEmployeeForm(companyDefaults(), employee));
    setEmployeeEditing(false);
    setEmployeeModal(employee);
  };

  const closeEmployeeModal = () => {
    setEmployeeModal(null);
    setEmployeeEditing(false);
    setEmployeeForm(buildEmployeeForm(companyDefaults()));
  };

  const handleEnroll = async () => {
    setLoading(true);
    const response = await enrollCompanyEmployees(staffId, employeeForm);
    setLoading(false);
    notify(response.success === 1 ? "success" : "error", response.message);
    if (response.success === 1) {
      closeEmployeeModal();
      loadSummary(staffId);
    }
  };

  const handleSaveEmployee = async () => {
    if (!employeeModal || employeeModal === "add") return;
    setLoading(true);
    const response = await updateCompanyEmployee(staffId, employeeModal.id, employeeForm);
    setLoading(false);
    notify(response.success === 1 ? "success" : "error", response.message || "Employee updated.");
    if (response.success === 1) {
      setEmployeeEditing(false);
      closeEmployeeModal();
      loadSummary(staffId);
    }
  };

  const openLoanModal = (loan, action = "view") => {
    setLoanComment(
      action === "approve"
        ? "Employee is in good standing"
        : action === "reject"
        ? ""
        : loan?.companyApprovalComment || loan?.rvOfCom || ""
    );
    setLoanModal({ loan, action });
  };

  const closeLoanModal = () => {
    setLoanModal(null);
    setLoanComment("");
  };

  const handleLoanDecision = async (action) => {
    const loan = loanModal?.loan;
    if (!loan) return;
    const comment = loanComment.trim();
    if (!comment) {
      notify(
        "error",
        action === "reject"
          ? "Enter a reason so SpeedCash admin can see why this was rejected."
          : "Enter a comment so SpeedCash admin can see why this was approved."
      );
      return;
    }

    setBusyId(loan.ID);
    const response =
      action === "reject"
        ? await rejectHrLoan(staffId, loan.ID, comment)
        : await approveHrLoan(staffId, loan.ID, comment);
    setBusyId("");
    notify(response.success ? "success" : "error", response.message);
    if (response.success) {
      closeLoanModal();
      loadSummary(staffId);
    }
  };

  const toggleStanding = async (employee) => {
    const next = employee.standing === "good" ? "flagged" : "good";
    const response = await updateCompanyEmployee(staffId, employee.id, { standing: next });
    notify(response.success === 1 ? "success" : "error", response.message || "Updated standing.");
    if (response.success === 1) {
      loadSummary(staffId);
      if (employeeModal && employeeModal !== "add") {
        setEmployeeModal({ ...employee, standing: next });
      }
    }
  };

  const openAddStaff = () => {
    setStaffForm(buildStaffForm());
    setStaffEditing(true);
    setShowStaffPassword(false);
    setStaffModal("add");
  };

  const openStaff = (user) => {
    setStaffForm(buildStaffForm(user));
    setStaffEditing(false);
    setShowStaffPassword(false);
    setStaffModal(user);
  };

  const closeStaffModal = () => {
    setStaffModal(null);
    setStaffEditing(false);
    setStaffForm(emptyStaff);
    setShowStaffPassword(false);
  };

  const handleCreateStaff = async () => {
    setLoading(true);
    const response = await createCompanyUser(staffId, staffForm);
    setLoading(false);
    notify(response.success === 1 ? "success" : "error", response.message);
    if (response.success === 1) {
      closeStaffModal();
      loadSummary(staffId);
    }
  };

  const handleSaveStaff = async () => {
    if (!staffModal || staffModal === "add") return;
    setLoading(true);
    const payload = { ...staffForm };
    if (!payload.password) delete payload.password;
    const response = await updateCompanyUser(staffId, staffModal.id, payload);
    setLoading(false);
    notify(response.success === 1 ? "success" : "error", response.message || "User updated.");
    if (response.success === 1) {
      closeStaffModal();
      loadSummary(staffId);
    }
  };

  const company = summary?.company || session?.company || {};
  const stats = summary?.stats || {};
  const analytics = summary?.analytics || {};
  const employees = useMemo(
    () => (Array.isArray(summary?.employees) ? summary.employees : []),
    [summary]
  );
  const companyUsers = useMemo(
    () => (Array.isArray(summary?.users) ? summary.users : []),
    [summary]
  );
  const loans = useMemo(
    () => (Array.isArray(summary?.loans) ? summary.loans : []),
    [summary]
  );
  const employeeNameByUserId = useMemo(() => {
    const map = {};
    employees.forEach((item) => {
      if (item.userId) map[item.userId] = item.fullName;
    });
    return map;
  }, [employees]);
  const pendingLoans = useMemo(
    () => loans.filter((item) => item.companyApprovalStatus === "pending"),
    [loans]
  );
  const payrollDue = summary?.payrollDue || [];
  const filteredEmployees = employees.filter((item) => {
    const haystack = `${item.fullName} ${item.idNumber} ${item.phone} ${item.department}`.toLowerCase();
    return haystack.includes(query.trim().toLowerCase());
  });
  const filteredUsers = companyUsers.filter((item) => {
    const haystack = `${item.fullName} ${item.email} ${item.phone} ${item.role}`.toLowerCase();
    return haystack.includes(userQuery.trim().toLowerCase());
  });

  if (!session) {
    return (
      <div className="hr-shell hr-login">
        <form className="hr-login-card" onSubmit={handleLogin}>
          <div className="hr-brand">
            <span>S</span> SPEED CASH
          </div>
          <h1>HR login</h1>
          {message && (tone === "error" || tone === "success") ? (
            <div className={`hr-banner ${tone}`}>{message}</div>
          ) : null}
          <label className="hr-field">
            <span>Company code</span>
            <input
              value={companyCode}
              onChange={(event) => setCompanyCode(event.target.value.toUpperCase())}
              autoCapitalize="characters"
              autoComplete="off"
            />
          </label>
          <label className="hr-field">
            <span>Work email</span>
            <input
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              autoComplete="username"
            />
          </label>
          <div className="hr-field">
            <span>Password</span>
            <div className="hr-password-wrap">
              <input
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete="current-password"
              />
              <button
                type="button"
                className="hr-password-toggle"
                onClick={() => setShowPassword((current) => !current)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                title={showPassword ? "Hide password" : "Show password"}
              >
                {showPassword ? "Hide" : "Show"}
              </button>
            </div>
          </div>
          <div className="hr-actions" style={{ marginTop: 18 }}>
            <button type="submit" className="hr-btn" disabled={loading}>
              {loading ? "Signing in..." : "Log in"}
            </button>
          </div>
        </form>
      </div>
    );
  }

  return (
    <div className="hr-shell hr-layout">
      <aside className="hr-sidebar">
        <div className="hr-brand">
          <span>S</span> {company.name || "Company"}
        </div>
        <nav>
          {[
            ["dashboard", "Dashboard"],
            ["employees", "Employees"],
            ["users", "Users"],
            ["loans", "Loan approvals"],
            ["payroll", "Payroll deductions"],
            ["company", "Company"],
          ].map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={`hr-nav-btn ${page === id ? "active" : ""}`}
              onClick={() => setPage(id)}
            >
              {label}
            </button>
          ))}
        </nav>
        <div className="hr-sidebar-meta">
          <div>{session.staff?.fullName || session.staff?.email}</div>
          <div>Code {company.companyCode}</div>
          <button type="button" className="hr-logout" onClick={handleLogout}>
            Log out
          </button>
        </div>
      </aside>

      <main className="hr-main">
        <div className="hr-topbar">
          <div>
            <p className="muted" style={{ margin: 0, color: "#ea580c", fontWeight: 800, letterSpacing: "0.12em", fontSize: 11 }}>
              {company.companyCode}
            </p>
            <h1 style={{ margin: "6px 0 0" }}>
              {page === "dashboard"
                ? "Payroll lending overview"
                : page === "employees"
                ? "Employee roster"
                : page === "users"
                ? "Company users"
                : page === "loans"
                ? "Good-standing approvals"
                : page === "payroll"
                ? "Month-end deductions"
                : "Company profile"}
            </h1>
          </div>
          {message ? (
            <div className={`hr-banner ${tone}`} style={{ marginTop: 0, maxWidth: 420 }}>
              {message}
            </div>
          ) : null}
        </div>

        {page === "dashboard" ? (
          <>
            <div className="hr-kpis">
              <div className="hr-kpi">
                <span>Employees</span>
                <strong>{stats.employees || 0}</strong>
              </div>
              <div className="hr-kpi">
                <span>Active in app</span>
                <strong>{stats.onboarded || 0}</strong>
              </div>
              <div className="hr-kpi">
                <span>Disbursed</span>
                <strong>{money(stats.disbursed)}</strong>
              </div>
              <div className="hr-kpi">
                <span>Outstanding</span>
                <strong>{money(stats.outstanding)}</strong>
              </div>
            </div>
            <div className="hr-grid">
              <section className="hr-card">
                <h2>Disbursed vs collected</h2>
                <Trend points={analytics.trend || []} />
              </section>
              <section className="hr-card">
                <h2>Loan mix</h2>
                <Donut items={analytics.statusMix || []} />
              </section>
            </div>
            <div className="hr-grid">
              <section className="hr-card">
                <h2>Activation</h2>
                <Donut items={analytics.onboardingMix || []} />
              </section>
              <section className="hr-card">
                <h2>Waiting on you</h2>
                <div className="hr-hbar">
                  {(analytics.departmentMix || []).map((item) => (
                    <div className="hr-hbar-row" key={item.label}>
                      <span>
                        <b>{item.label}</b>
                        <b>{item.value}</b>
                      </span>
                      <div className="hr-hbar-track">
                        <b style={{ width: `${Math.min(100, item.value * 12)}%`, background: item.color }} />
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          </>
        ) : null}

        {page === "employees" ? (
          <section className="hr-card">
            <div className="hr-toolbar">
              <input
                className="hr-search"
                placeholder="Search name, ID, phone, department"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
              <button type="button" className="hr-btn" onClick={openAddEmployee}>
                Add employee
              </button>
            </div>
            <div style={{ overflow: "auto", marginTop: 12 }}>
              <table className="hr-table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>ID</th>
                    <th>Limit</th>
                    <th>Interest</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredEmployees.length === 0 ? (
                    <tr>
                      <td colSpan="5">No employees yet.</td>
                    </tr>
                  ) : (
                    filteredEmployees.map((employee) => (
                      <tr
                        key={employee.id}
                        className="hr-row-click"
                        onClick={() => openEmployee(employee)}
                      >
                        <td>
                          <strong>{employee.fullName}</strong>
                          <div className="muted">{employee.phone}</div>
                        </td>
                        <td>{employee.idNumber}</td>
                        <td>{money(employee.eligibleAmount)}</td>
                        <td>{employee.interestRate || company.defaultInterestRate || 0}%</td>
                        <td>
                          <span
                            className="hr-pill"
                            style={{
                              background: employee.status === "onboarded" ? "#ecfdf5" : "#fff7ed",
                            }}
                          >
                            {employee.status === "onboarded" ? "In app" : "Loaded"}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        ) : null}

        {page === "users" ? (
          <section className="hr-card">
            <div className="hr-toolbar">
              <input
                className="hr-search"
                placeholder="Search name, email, phone"
                value={userQuery}
                onChange={(event) => setUserQuery(event.target.value)}
              />
              <button type="button" className="hr-btn" onClick={openAddStaff}>
                Add user
              </button>
            </div>
            <div style={{ overflow: "auto", marginTop: 12 }}>
              <table className="hr-table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Email</th>
                    <th>Phone</th>
                    <th>Role</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredUsers.length === 0 ? (
                    <tr>
                      <td colSpan="5">No company users yet.</td>
                    </tr>
                  ) : (
                    filteredUsers.map((user) => (
                      <tr
                        key={user.id}
                        className="hr-row-click"
                        onClick={() => openStaff(user)}
                      >
                        <td>
                          <strong>{user.fullName}</strong>
                          <div className="muted">{user.companyCode}</div>
                        </td>
                        <td>{user.email}</td>
                        <td>{user.phone || "-"}</td>
                        <td>{user.role}</td>
                        <td>
                          <span
                            className="hr-pill"
                            style={{ background: user.isActive ? "#ecfdf5" : "#fff1f2" }}
                          >
                            {user.isActive ? "Active" : "Inactive"}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        ) : null}

        {page === "loans" ? (
          <section className="hr-card">
            <h2>Confirm good standing, then SpeedCash can pay</h2>
            <div style={{ overflow: "auto", marginTop: 16 }}>
              <table className="hr-table">
                <thead>
                  <tr>
                    <th>Loan</th>
                    <th>Amount</th>
                    <th>With interest</th>
                    <th>Term</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {pendingLoans.length === 0 ? (
                    <tr>
                      <td colSpan="5">No pending requests.</td>
                    </tr>
                  ) : (
                    pendingLoans.map((loan) => (
                      <tr
                        key={loan.ID}
                        className="hr-row-click"
                        onClick={() => openLoanModal(loan, "view")}
                      >
                        <td>
                          <strong>{loan.ID}</strong>
                          <div className="muted">{employeeNameByUserId[loan.userId] || loan.userId}</div>
                        </td>
                        <td>{money(loan.amount)}</td>
                        <td>{money(loan.repaymentAmount)}</td>
                        <td>{loan.duration}</td>
                        <td>
                          <div className="hr-actions">
                            <button
                              type="button"
                              className="hr-btn"
                              disabled={busyId === loan.ID}
                              onClick={(event) => {
                                event.stopPropagation();
                                openLoanModal(loan, "approve");
                              }}
                            >
                              Approve
                            </button>
                            <button
                              type="button"
                              className="hr-btn-danger"
                              disabled={busyId === loan.ID}
                              onClick={(event) => {
                                event.stopPropagation();
                                openLoanModal(loan, "reject");
                              }}
                            >
                              Not in standing
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        ) : null}

        {page === "payroll" ? (
          <section className="hr-card">
            <h2>Deductions due this cycle</h2>
            <table className="hr-table">
              <thead>
                <tr>
                  <th>Loan</th>
                  <th>Employee</th>
                  <th>Due</th>
                  <th>Paid</th>
                  <th>Balance</th>
                </tr>
              </thead>
              <tbody>
                {payrollDue.length === 0 ? (
                  <tr>
                    <td colSpan="5">No outstanding payroll deductions.</td>
                  </tr>
                ) : (
                  payrollDue.map((loan) => (
                    <tr key={loan.ID}>
                      <td>{loan.ID}</td>
                      <td>{employeeNameByUserId[loan.userId] || loan.userId}</td>
                      <td>{money(loan.repaymentAmount)}</td>
                      <td>{money(loan.amountPaid)}</td>
                      <td>
                        {money(Math.max(Number(loan.repaymentAmount || 0) - Number(loan.amountPaid || 0), 0))}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </section>
        ) : null}

        {page === "company" ? (
          <section className="hr-card">
            <h2>{company.name}</h2>
            <div className="hr-kpis" style={{ marginTop: 16 }}>
              <div className="hr-kpi">
                <span>Company code</span>
                <strong>{company.companyCode}</strong>
              </div>
              <div className="hr-kpi">
                <span>Two-step approval</span>
                <strong>{company.twoStepApproval ? "On" : "Off"}</strong>
              </div>
              <div className="hr-kpi">
                <span>Default interest</span>
                <strong>{company.defaultInterestRate || 0}%</strong>
              </div>
              <div className="hr-kpi">
                <span>Repayment rate</span>
                <strong>{stats.repaymentRate || 0}%</strong>
              </div>
            </div>
          </section>
        ) : null}
      </main>

      {employeeModal ? (
        <HrModal
          title={employeeModal === "add" ? "Add employee" : employeeForm.firstName ? `${employeeForm.firstName} ${employeeForm.lastName}` : "Employee"}
          onClose={closeEmployeeModal}
        >
          <div className="hr-form-grid">
            {EMPLOYEE_FIELDS.map(([key, label]) => (
              <label key={key} className="hr-field">
                <span>{label}</span>
                <input
                  type={key === "dob" ? "date" : "text"}
                  value={employeeForm[key]}
                  disabled={employeeModal !== "add" && !employeeEditing}
                  onChange={(event) =>
                    setEmployeeForm((current) => ({ ...current, [key]: event.target.value }))
                  }
                />
              </label>
            ))}
          </div>
          {employeeModal !== "add" ? (
            <p className="muted" style={{ marginTop: 12 }}>
              Standing: {employeeModal.standing === "good" ? "Good" : "Flagged"}
            </p>
          ) : null}
          <div className="hr-actions" style={{ marginTop: 18 }}>
            {employeeModal === "add" ? (
              <button type="button" className="hr-btn" onClick={handleEnroll} disabled={loading}>
                {loading ? "Saving..." : "Save employee"}
              </button>
            ) : (
              <>
                <button
                  type="button"
                  className="hr-btn"
                  disabled={loading}
                  onClick={() => {
                    if (employeeEditing) handleSaveEmployee();
                    else setEmployeeEditing(true);
                  }}
                >
                  {loading ? "Saving..." : employeeEditing ? "Save" : "Edit"}
                </button>
                <button
                  type="button"
                  className="hr-btn-ghost"
                  onClick={() => toggleStanding(employeeModal)}
                >
                  {employeeModal.standing === "good" ? "Flag" : "Clear flag"}
                </button>
              </>
            )}
          </div>
        </HrModal>
      ) : null}

      {loanModal?.loan ? (
        <HrModal
          title={`Loan ${loanModal.loan.ID}`}
          onClose={closeLoanModal}
        >
          <div className="hr-detail-grid">
            <div>
              <span>Employee</span>
              <strong>
                {employeeNameByUserId[loanModal.loan.userId] ||
                  employees.find((item) => item.userId === loanModal.loan.userId)?.fullName ||
                  loanModal.loan.userId}
              </strong>
            </div>
            <div>
              <span>Phone</span>
              <strong>
                {employees.find((item) => item.userId === loanModal.loan.userId)?.phone ||
                  loanModal.loan.phone ||
                  "-"}
              </strong>
            </div>
            <div>
              <span>Amount</span>
              <strong>{money(loanModal.loan.amount)}</strong>
            </div>
            <div>
              <span>With interest</span>
              <strong>{money(loanModal.loan.repaymentAmount)}</strong>
            </div>
            <div>
              <span>Term</span>
              <strong>{loanModal.loan.duration || "-"}</strong>
            </div>
            <div>
              <span>Status</span>
              <strong>{loanModal.loan.loanStatus || "Company Review"}</strong>
            </div>
          </div>
          <label className="hr-field">
            <span>
              {loanModal.action === "reject"
                ? "Why is this employee not in good standing?"
                : "Comment for SpeedCash admin"}
            </span>
            <textarea
              value={loanComment}
              onChange={(event) => setLoanComment(event.target.value)}
              placeholder="This comment is visible to SpeedCash admin."
            />
          </label>
          <div className="hr-actions" style={{ marginTop: 18 }}>
            <button
              type="button"
              className="hr-btn"
              disabled={busyId === loanModal.loan.ID}
              onClick={() => handleLoanDecision("approve")}
            >
              {busyId === loanModal.loan.ID ? "Working..." : "Approve"}
            </button>
            <button
              type="button"
              className="hr-btn-danger"
              disabled={busyId === loanModal.loan.ID}
              onClick={() => handleLoanDecision("reject")}
            >
              Not in standing
            </button>
          </div>
        </HrModal>
      ) : null}

      {staffModal ? (
        <HrModal
          title={staffModal === "add" ? "Add user" : staffForm.firstName ? `${staffForm.firstName} ${staffForm.lastName}` : "Company user"}
          onClose={closeStaffModal}
        >
          <div className="hr-form-grid">
            {STAFF_FIELDS.map(([key, label]) => (
              <label key={key} className="hr-field">
                <span>{key === "password" && staffModal !== "add" ? "New password" : label}</span>
                {key === "role" ? (
                  <select
                    value={staffForm.role}
                    disabled={staffModal !== "add" && !staffEditing}
                    onChange={(event) =>
                      setStaffForm((current) => ({ ...current, role: event.target.value }))
                    }
                  >
                    <option value="hr">HR</option>
                    <option value="admin">Admin</option>
                  </select>
                ) : key === "password" ? (
                  <div className="hr-password-wrap">
                    <input
                      type={showStaffPassword ? "text" : "password"}
                      value={staffForm.password}
                      disabled={staffModal !== "add" && !staffEditing}
                      placeholder={staffModal === "add" ? "" : "Leave blank to keep"}
                      onChange={(event) =>
                        setStaffForm((current) => ({ ...current, password: event.target.value }))
                      }
                    />
                    <button
                      type="button"
                      className="hr-password-toggle"
                      onClick={() => setShowStaffPassword((current) => !current)}
                    >
                      {showStaffPassword ? "Hide" : "Show"}
                    </button>
                  </div>
                ) : (
                  <input
                    type={key === "email" ? "email" : "text"}
                    value={staffForm[key]}
                    disabled={staffModal !== "add" && !staffEditing}
                    onChange={(event) =>
                      setStaffForm((current) => ({ ...current, [key]: event.target.value }))
                    }
                  />
                )}
              </label>
            ))}
          </div>
          <div className="hr-actions" style={{ marginTop: 18 }}>
            {staffModal === "add" ? (
              <button type="button" className="hr-btn" onClick={handleCreateStaff} disabled={loading}>
                {loading ? "Saving..." : "Save user"}
              </button>
            ) : (
              <button
                type="button"
                className="hr-btn"
                disabled={loading}
                onClick={() => {
                  if (staffEditing) handleSaveStaff();
                  else setStaffEditing(true);
                }}
              >
                {loading ? "Saving..." : staffEditing ? "Save" : "Edit"}
              </button>
            )}
          </div>
        </HrModal>
      ) : null}
    </div>
  );
}
