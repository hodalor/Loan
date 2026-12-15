import React from "react";
import SimpleDataTable from "../../../components/tables/SimpleDataTable";
import { GlobalContext } from "../../../libs/context/globalContext";
import {
  _approveCompanyLoan,
  _getCompanies,
  _getCompanyLoans,
  _rejectCompanyLoan,
} from "../../../handlers/companies";
import { SummaryTile, inputClassName, statusBadge } from "../shared";

const TABS = [
  { id: "pending-admin", label: "Waiting for us" },
  { id: "pending-company", label: "Waiting for company" },
  { id: "granted", label: "Granted" },
  { id: "rejected", label: "Rejected" },
  { id: "", label: "All" },
];

export default function CompanyLoans() {
  const { setAlerts, _hasAccess } = React.useContext(GlobalContext);
  const canApprove = _hasAccess("action:company:approve") || _hasAccess("nav:/company-loans");
  const [companies, setCompanies] = React.useState([]);
  const [loans, setLoans] = React.useState([]);
  const [loading, setLoading] = React.useState(true);
  const [status, setStatus] = React.useState("pending-admin");
  const [companyId, setCompanyId] = React.useState("");
  const [busyId, setBusyId] = React.useState("");

  const notify = React.useCallback(
    (type, msg) => setAlerts((current) => ({ ...current, open: true, type, msg })),
    [setAlerts]
  );

  const load = React.useCallback(async () => {
    setLoading(true);
    const [companyResp, loanResp] = await Promise.all([
      _getCompanies(),
      _getCompanyLoans({ status, companyId }),
    ]);
    setLoading(false);
    if (companyResp.success === 1) {
      setCompanies(Array.isArray(companyResp.data) ? companyResp.data : []);
    }
    if (loanResp.success === 0) {
      notify("error", loanResp.message || "Could not load company loans.");
      return;
    }
    setLoans(Array.isArray(loanResp.data) ? loanResp.data : []);
  }, [companyId, status, notify]);

  React.useEffect(() => {
    load();
  }, [load]);

  const handleApprove = async (row) => {
    setBusyId(row.ID);
    const response = await _approveCompanyLoan(row.ID, {
      comment: "Admin approval after company go-ahead",
    });
    setBusyId("");
    notify(response.success === 1 ? "success" : "error", response.message);
    if (response.success === 1) load();
  };

  const handleReject = async (row) => {
    const comment = window.prompt("Rejection reason", "") || "";
    setBusyId(row.ID);
    const response = await _rejectCompanyLoan(row.ID, { comment });
    setBusyId("");
    notify(response.success === 1 ? "success" : "error", response.message);
    if (response.success === 1) load();
  };

  return (
    <div className="space-y-5">
      <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-soft">
        <div className="mb-5">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-orange-600">
            Company lending
          </p>
          <h1 className="mt-1 text-2xl font-semibold text-slate-900">Company loans</h1>
          <p className="mt-1 text-sm text-slate-500">
            Individual loans stay in Order Center. These are payroll loans that first hit the
            employer, then SpeedCash if two-step is on.
          </p>
        </div>

        <div className="mb-4 grid gap-3 sm:grid-cols-3">
          <SummaryTile
            label="Waiting for us"
            value={loans.filter((item) => item.adminApprovalStatus === "pending").length}
            tone="warning"
          />
          <SummaryTile
            label="Waiting for company"
            value={loans.filter((item) => item.companyApprovalStatus === "pending").length}
          />
          <SummaryTile
            label="Granted"
            value={loans.filter((item) => item.loanStatus === "Granted").length}
            tone="success"
          />
        </div>

        <div className="mb-4 flex flex-wrap gap-2">
          {TABS.map((tab) => (
            <button
              key={tab.id || "all"}
              type="button"
              onClick={() => setStatus(tab.id)}
              className={`rounded-full px-4 py-2 text-sm font-semibold ${
                status === tab.id
                  ? "bg-orange-500 text-white"
                  : "bg-slate-100 text-slate-600"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <select
          className={`${inputClassName} mb-4 max-w-sm`}
          value={companyId}
          onChange={(event) => setCompanyId(event.target.value)}
        >
          <option value="">All companies</option>
          {companies.map((company) => (
            <option key={company.id} value={company.id}>
              {company.name}
            </option>
          ))}
        </select>

        <SimpleDataTable
          loading={loading}
          rows={loans.map((item) => ({ ...item, id: item.ID || item._id }))}
          emptyMessage="No company loans in this view."
          columns={[
            { key: "ID", label: "Loan ID", cellClassName: "font-semibold" },
            { key: "companyName", label: "Company" },
            { key: "name", label: "Employee" },
            { key: "phone", label: "Phone" },
            { key: "amount", label: "Amount" },
            { key: "repaymentAmount", label: "With interest" },
            { key: "duration", label: "Term" },
            {
              key: "loanStatus",
              label: "Status",
              render: (row) => (
                <span className={`rounded-full px-3 py-1 text-xs font-semibold ${statusBadge(row.loanStatus)}`}>
                  {row.loanStatus}
                </span>
              ),
            },
            { key: "companyApprovedBy", label: "HR approved by" },
            {
              key: "actions",
              label: "Actions",
              render: (row) =>
                canApprove &&
                row.companyApprovalStatus === "approved" &&
                row.adminApprovalStatus === "pending" ? (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={busyId === row.ID}
                      onClick={() => handleApprove(row)}
                      className="rounded-2xl bg-emerald-600 px-3 py-2 text-xs font-semibold text-white"
                    >
                      {busyId === row.ID ? "Working..." : "Approve & send"}
                    </button>
                    <button
                      type="button"
                      disabled={busyId === row.ID}
                      onClick={() => handleReject(row)}
                      className="rounded-2xl bg-rose-600 px-3 py-2 text-xs font-semibold text-white"
                    >
                      Reject
                    </button>
                  </div>
                ) : (
                  <span className="text-slate-400">
                    {row.companyApprovalStatus === "pending" ? "Awaiting HR" : "—"}
                  </span>
                ),
            },
          ]}
        />
      </div>
    </div>
  );
}
