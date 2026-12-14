import { useEffect, useMemo, useState } from "react";
import {
  approveHrLoan,
  enrollCompanyEmployees,
  fetchCompanyPortal,
  loginCompanyStaff,
  rejectHrLoan,
} from "./api/company";

const SESSION_KEY = "loan-company-hr-session";
const emptyEmployee = {
  firstName: "",
  lastName: "",
  idNumber: "",
  dob: "",
  phone: "",
  eligibleAmount: "",
  interestRate: "",
  jobTitle: "",
};

export default function CompanyPortal({ onBackToCustomer }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("Sign in with the HR account issued during company onboarding.");
  const [tone, setTone] = useState("info");
  const [session, setSession] = useState(null);
  const [summary, setSummary] = useState(null);
  const [tab, setTab] = useState("loans");
  const [employeeForm, setEmployeeForm] = useState(emptyEmployee);
  const [busyId, setBusyId] = useState("");

  const staffId = session?.staff?.id || "";

  const notify = (nextTone, text) => {
    setTone(nextTone);
    setMessage(text);
  };

  const loadSummary = async (id = staffId) => {
    if (!id) return;
    const response = await fetchCompanyPortal(id);
    if (response.success === 0) {
      notify("error", response.message || "Could not load company workspace.");
      return;
    }
    setSummary(response.data);
  };

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(SESSION_KEY) || "null");
      if (saved?.staff?.id) {
        setSession(saved);
        loadSummary(saved.staff.id);
      }
    } catch (error) {
      localStorage.removeItem(SESSION_KEY);
    }
  }, []);

  const pendingLoans = useMemo(
    () =>
      (summary?.loans || []).filter((item) => item.companyApprovalStatus === "pending"),
    [summary]
  );

  const handleLogin = async () => {
    setLoading(true);
    const response = await loginCompanyStaff({ email, password });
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
  };

  const handleEnroll = async () => {
    setLoading(true);
    const response = await enrollCompanyEmployees(staffId, employeeForm);
    setLoading(false);
    notify(response.success === 1 ? "success" : "error", response.message);
    if (response.success === 1) {
      setEmployeeForm(emptyEmployee);
      loadSummary();
    }
  };

  const handleApprove = async (loan) => {
    setBusyId(loan.ID);
    const response = await approveHrLoan(staffId, loan.ID, "Employee is in good standing");
    setBusyId("");
    notify(response.success === 1 ? "success" : "error", response.message);
    if (response.success === 1) loadSummary();
  };

  const handleReject = async (loan) => {
    const comment = window.prompt("Why is this employee not in good standing?", "") || "";
    setBusyId(loan.ID);
    const response = await rejectHrLoan(staffId, loan.ID, comment);
    setBusyId("");
    notify(response.success === 1 ? "success" : "error", response.message);
    if (response.success === 1) loadSummary();
  };

  if (!session) {
    return (
      <section className="form-card form-card-auth">
        <div className={`message-banner message-${tone}`}>{message}</div>
        <div className="section-head compact-head">
          <div>
            <p className="section-kicker">Company HR</p>
            <h2>Employer login</h2>
          </div>
        </div>
        <div className="form-grid single">
          <label className="field">
            <span>Email</span>
            <input value={email} onChange={(event) => setEmail(event.target.value)} />
          </label>
          <label className="field">
            <span>Password</span>
            <input
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </label>
        </div>
        <div className="actions">
          <button type="button" className="ghost-btn" onClick={onBackToCustomer}>
            Back
          </button>
          <button type="button" className="primary-btn" onClick={handleLogin} disabled={loading}>
            {loading ? "Signing in..." : "Login"}
          </button>
        </div>
      </section>
    );
  }

  const company = summary?.company || session.company || {};
  const stats = summary?.stats || {};

  return (
    <section className="form-card">
      <div className={`message-banner message-${tone}`}>{message}</div>
      <div className="section-head">
        <div>
          <p className="section-kicker">{company.companyCode}</p>
          <h2>{company.name || "Company workspace"}</h2>
          <p className="support-copy">
            Two-step {company.twoStepApproval ? "is on: you approve, then SpeedCash sends money." : "is off: your approval sends money immediately."}
          </p>
        </div>
        <button type="button" className="ghost-btn slim-btn" onClick={handleLogout}>
          Logout
        </button>
      </div>

      <div className="offer-metrics">
        <div>
          <span>Employees</span>
          <strong>{stats.employees || 0}</strong>
        </div>
        <div>
          <span>Self onboarded</span>
          <strong>{stats.onboarded || 0}</strong>
        </div>
        <div>
          <span>Waiting for you</span>
          <strong>{stats.pendingCompany || 0}</strong>
        </div>
      </div>

      <div className="link-row">
        <button type="button" className="inline-link" onClick={() => setTab("loans")}>
          Loan queue
        </button>
        <button type="button" className="inline-link" onClick={() => setTab("employees")}>
          Employees
        </button>
        <button type="button" className="inline-link" onClick={() => setTab("enroll")}>
          Enroll
        </button>
      </div>

      {tab === "loans" ? (
        <div className="portal-stack">
          {pendingLoans.length === 0 ? (
            <p className="support-copy">No pending employee loan requests.</p>
          ) : (
            pendingLoans.map((loan) => (
              <div key={loan.ID} className="loan-lock-card">
                <div className="offer-card-head">
                  <p className="section-kicker">{loan.ID}</p>
                  <h2>{loan.amount}</h2>
                </div>
                <p className="lock-copy">
                  Repay {loan.repaymentAmount} by payroll ({loan.duration}). Confirm this employee is in
                  good standing before giving SpeedCash the go-ahead.
                </p>
                <div className="actions">
                  <button
                    type="button"
                    className="primary-btn"
                    disabled={busyId === loan.ID}
                    onClick={() => handleApprove(loan)}
                  >
                    {busyId === loan.ID ? "Working..." : "Approve"}
                  </button>
                  <button
                    type="button"
                    className="ghost-btn"
                    disabled={busyId === loan.ID}
                    onClick={() => handleReject(loan)}
                  >
                    Not in good standing
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      ) : null}

      {tab === "employees" ? (
        <div className="portal-stack">
          {(summary?.employees || []).map((employee) => (
            <div key={employee.id} className="support-card-row">
              <div>
                <strong>{employee.fullName}</strong>
                <p>
                  {employee.idNumber} · {employee.phone} · {employee.status} · limit {employee.eligibleAmount}
                </p>
              </div>
            </div>
          ))}
        </div>
      ) : null}

      {tab === "enroll" ? (
        <div className="form-grid">
          {Object.entries({
            firstName: "First name",
            lastName: "Last name",
            idNumber: "ID number",
            dob: "Date of birth",
            phone: "Phone",
            eligibleAmount: "Amount they can take",
            interestRate: "Interest %",
            jobTitle: "Job title",
          }).map(([key, label]) => (
            <label key={key} className="field">
              <span>{label}</span>
              <input
                type={key === "dob" ? "date" : "text"}
                value={employeeForm[key]}
                onChange={(event) =>
                  setEmployeeForm((current) => ({ ...current, [key]: event.target.value }))
                }
              />
            </label>
          ))}
          <div className="actions single-action">
            <button type="button" className="primary-btn" onClick={handleEnroll} disabled={loading}>
              {loading ? "Saving..." : "Enroll employee"}
            </button>
          </div>
        </div>
      ) : null}
    </section>
  );
}
