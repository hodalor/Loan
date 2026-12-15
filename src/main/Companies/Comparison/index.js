import React from "react";
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  BarElement,
  Title,
  Tooltip,
  Legend,
} from "chart.js";
import { Bar } from "react-chartjs-2";
import SimpleDataTable from "../../../components/tables/SimpleDataTable";
import { GlobalContext } from "../../../libs/context/globalContext";
import { _getCompanyAnalytics } from "../../../handlers/companies";
import { SummaryTile, statusBadge } from "../shared";

ChartJS.register(CategoryScale, LinearScale, BarElement, Title, Tooltip, Legend);

const money = (value) =>
  Number(value || 0).toLocaleString(undefined, { maximumFractionDigits: 0 });

export default function CompanyComparison() {
  const { setAlerts } = React.useContext(GlobalContext);
  const [rows, setRows] = React.useState([]);
  const [loading, setLoading] = React.useState(true);
  const [sortKey, setSortKey] = React.useState("disbursed");

  React.useEffect(() => {
    const load = async () => {
      setLoading(true);
      const response = await _getCompanyAnalytics();
      setLoading(false);
      if (response.success === 0) {
        setAlerts((current) => ({
          ...current,
          open: true,
          type: "error",
          msg: response.message || "Could not load comparison.",
        }));
        return;
      }
      setRows(Array.isArray(response.data?.comparison) ? response.data.comparison : []);
    };
    load();
  }, [setAlerts]);

  const sorted = React.useMemo(() => {
    return [...rows].sort((a, b) => Number(b[sortKey] || 0) - Number(a[sortKey] || 0));
  }, [rows, sortKey]);

  const totals = React.useMemo(
    () =>
      rows.reduce(
        (acc, item) => {
          acc.employees += item.employeeCount || 0;
          acc.loans += item.loanCount || 0;
          acc.disbursed += item.disbursed || 0;
          acc.collected += item.collected || 0;
          acc.outstanding += item.outstanding || 0;
          return acc;
        },
        { employees: 0, loans: 0, disbursed: 0, collected: 0, outstanding: 0 }
      ),
    [rows]
  );

  const chartRows = sorted.slice(0, 10);

  return (
    <div className="space-y-5">
      <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-soft">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-orange-600">
          Company lending
        </p>
        <h1 className="mt-1 text-2xl font-semibold text-slate-900">Company comparison</h1>
        <p className="mt-1 max-w-3xl text-sm text-slate-500">
          Rank employers by headcount, loan volume, collections, and how well payroll deductions
          are coming back. This is the view EWA / salary-advance desks use to spot risk early.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <SummaryTile label="Employees" value={totals.employees} />
        <SummaryTile label="Loans" value={totals.loans} />
        <SummaryTile label="Disbursed" value={money(totals.disbursed)} />
        <SummaryTile label="Collected" value={money(totals.collected)} tone="success" />
        <SummaryTile label="Outstanding" value={money(totals.outstanding)} tone="warning" />
      </div>

      <section className="grid gap-5 xl:grid-cols-2">
        <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-soft">
          <h2 className="text-lg font-semibold">Loans by company</h2>
          <div className="mt-4 h-[280px]">
            <Bar
              options={{ responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } } }}
              data={{
                labels: chartRows.map((item) => item.name),
                datasets: [
                  {
                    data: chartRows.map((item) => item.loanCount),
                    backgroundColor: "#2563eb",
                    borderRadius: 8,
                  },
                ],
              }}
            />
          </div>
        </div>
        <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-soft">
          <h2 className="text-lg font-semibold">Repayment rate</h2>
          <div className="mt-4 h-[280px]">
            <Bar
              options={{
                indexAxis: "y",
                responsive: true,
                maintainAspectRatio: false,
                plugins: { legend: { display: false } },
                scales: { x: { max: 100 } },
              }}
              data={{
                labels: chartRows.map((item) => item.name),
                datasets: [
                  {
                    data: chartRows.map((item) => item.repaymentRate),
                    backgroundColor: "#10b981",
                    borderRadius: 8,
                  },
                ],
              }}
            />
          </div>
        </div>
      </section>

      <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-soft">
        <div className="mb-4 flex flex-wrap gap-2">
          {[
            ["disbursed", "Disbursed"],
            ["outstanding", "Outstanding"],
            ["repaymentRate", "Repayment %"],
            ["employeeCount", "Employees"],
            ["loanCount", "Loans"],
            ["overdueCount", "Overdue"],
          ].map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setSortKey(key)}
              className={`rounded-full px-4 py-2 text-sm font-semibold ${
                sortKey === key ? "bg-orange-500 text-white" : "bg-slate-100 text-slate-600"
              }`}
            >
              Sort: {label}
            </button>
          ))}
        </div>

        <SimpleDataTable
          loading={loading}
          rows={sorted.map((item) => ({ ...item, id: item.id }))}
          emptyMessage="No companies to compare yet."
          columns={[
            { key: "name", label: "Company", cellClassName: "font-semibold" },
            { key: "companyCode", label: "Code" },
            { key: "employeeCount", label: "Staff" },
            { key: "onboardedCount", label: "Active in app" },
            { key: "loanCount", label: "Loans" },
            {
              key: "disbursed",
              label: "Disbursed",
              render: (row) => money(row.disbursed),
            },
            {
              key: "collected",
              label: "Collected",
              render: (row) => money(row.collected),
            },
            {
              key: "outstanding",
              label: "Outstanding",
              render: (row) => money(row.outstanding),
            },
            {
              key: "repaymentRate",
              label: "Repay %",
              render: (row) => `${row.repaymentRate || 0}%`,
            },
            {
              key: "utilization",
              label: "Utilisation",
              render: (row) => `${row.utilization || 0}%`,
            },
            { key: "overdueCount", label: "Overdue" },
            {
              key: "status",
              label: "Status",
              render: (row) => (
                <span className={`rounded-full px-3 py-1 text-xs font-semibold ${statusBadge(row.status)}`}>
                  {row.status}
                </span>
              ),
            },
          ]}
        />
      </div>
    </div>
  );
}
