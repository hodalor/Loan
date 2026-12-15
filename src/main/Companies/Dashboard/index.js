import React from "react";
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  BarElement,
  ArcElement,
  Title,
  Tooltip,
  Legend,
  PointElement,
  LineElement,
  Filler,
} from "chart.js";
import { Bar, Line, Doughnut } from "react-chartjs-2";
import { GlobalContext } from "../../../libs/context/globalContext";
import { _getCompanyAnalytics } from "../../../handlers/companies";
import { SummaryTile } from "../shared";

ChartJS.register(
  CategoryScale,
  LinearScale,
  BarElement,
  ArcElement,
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Filler,
  Legend
);

const money = (value) =>
  `K${Number(value || 0).toLocaleString(undefined, { maximumFractionDigits: 0 })}`;

const chartOptions = {
  responsive: true,
  maintainAspectRatio: false,
  plugins: {
    legend: { position: "bottom", labels: { boxWidth: 12, usePointStyle: true } },
  },
};

export default function CompanyDashboard() {
  const { setAlerts } = React.useContext(GlobalContext);
  const [data, setData] = React.useState(null);
  const [loading, setLoading] = React.useState(true);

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
          msg: response.message || "Could not load company analytics.",
        }));
        return;
      }
      setData(response.data);
    };
    load();
  }, [setAlerts]);

  const totals = data?.totals || {};
  const trend = data?.trend || [];
  const statusMix = data?.statusMix || [];
  const onboardingMix = data?.onboardingMix || [];
  const topCompanies = data?.topCompanies || [];

  return (
    <div className="space-y-5">
      <section className="overflow-hidden rounded-3xl bg-gradient-to-r from-[#0b1220] via-[#101a2e] to-[#13213a] p-5 text-white shadow-soft">
        <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-orange-200">
              Company lending
            </p>
            <h1 className="mt-2 text-2xl font-semibold xl:text-3xl">Payroll loan dashboard</h1>
            <p className="mt-1 max-w-xl text-sm text-slate-300">
              Compare employers, watch activation, and see what is still sitting with HR versus
              ready for SpeedCash approval.
            </p>
          </div>
          <p className="text-xs text-slate-400">Last 6 months</p>
        </div>
      </section>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <SummaryTile label="Companies" value={loading ? "—" : totals.companies || 0} />
        <SummaryTile
          label="Employees"
          value={loading ? "—" : totals.employees || 0}
          tone="success"
        />
        <SummaryTile label="Disbursed" value={loading ? "—" : money(totals.disbursed)} />
        <SummaryTile
          label="Outstanding"
          value={loading ? "—" : money(totals.outstanding)}
          tone="warning"
        />
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <SummaryTile label="Collected" value={loading ? "—" : money(totals.collected)} tone="success" />
        <SummaryTile
          label="Repayment rate"
          value={loading ? "—" : `${totals.repaymentRate || 0}%`}
        />
        <SummaryTile
          label="Waiting for HR"
          value={loading ? "—" : totals.pendingCompany || 0}
          tone="warning"
        />
        <SummaryTile
          label="Waiting for us"
          value={loading ? "—" : totals.pendingAdmin || 0}
          tone="danger"
        />
      </div>

      <section className="grid gap-5 xl:grid-cols-[1.4fr_1fr]">
        <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-soft">
          <div className="mb-4">
            <h2 className="text-lg font-semibold text-slate-900">Disbursed vs collected</h2>
            <p className="text-sm text-slate-500">Monthly payroll loan volume across all companies.</p>
          </div>
          <div className="h-[320px]">
            <Line
              options={{
                ...chartOptions,
                plugins: { ...chartOptions.plugins, legend: { position: "top" } },
              }}
              data={{
                labels: trend.map((item) => item.label),
                datasets: [
                  {
                    fill: true,
                    label: "Disbursed",
                    data: trend.map((item) => item.disbursed),
                    borderColor: "#2563eb",
                    backgroundColor: "rgba(37, 99, 235, 0.16)",
                    tension: 0.35,
                  },
                  {
                    fill: true,
                    label: "Collected",
                    data: trend.map((item) => item.collected),
                    borderColor: "#10b981",
                    backgroundColor: "rgba(16, 185, 129, 0.12)",
                    tension: 0.35,
                  },
                ],
              }}
            />
          </div>
        </div>

        <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-soft">
          <div className="mb-4">
            <h2 className="text-lg font-semibold text-slate-900">Loan mix</h2>
            <p className="text-sm text-slate-500">Where payroll applications sit today.</p>
          </div>
          <div className="h-[320px]">
            {statusMix.length ? (
              <Doughnut
                options={chartOptions}
                data={{
                  labels: statusMix.map((item) => item.label),
                  datasets: [
                    {
                      data: statusMix.map((item) => item.value),
                      backgroundColor: statusMix.map((item) => item.color),
                      borderWidth: 0,
                    },
                  ],
                }}
              />
            ) : (
              <p className="py-20 text-center text-sm text-slate-500">No company loans yet.</p>
            )}
          </div>
        </div>
      </section>

      <section className="grid gap-5 xl:grid-cols-[1fr_1.2fr]">
        <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-soft">
          <div className="mb-4">
            <h2 className="text-lg font-semibold text-slate-900">Employee activation</h2>
            <p className="text-sm text-slate-500">Loaded by HR versus self-onboarded in the app.</p>
          </div>
          <div className="h-[280px]">
            {onboardingMix.length ? (
              <Doughnut
                options={chartOptions}
                data={{
                  labels: onboardingMix.map((item) => item.label),
                  datasets: [
                    {
                      data: onboardingMix.map((item) => item.value),
                      backgroundColor: onboardingMix.map((item) => item.color),
                      borderWidth: 0,
                    },
                  ],
                }}
              />
            ) : (
              <p className="py-20 text-center text-sm text-slate-500">No employees enrolled yet.</p>
            )}
          </div>
        </div>

        <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-soft">
          <div className="mb-4">
            <h2 className="text-lg font-semibold text-slate-900">Top companies by disbursed</h2>
            <p className="text-sm text-slate-500">Which employers are using payroll lending the most.</p>
          </div>
          <div className="h-[280px]">
            {topCompanies.length ? (
              <Bar
                options={{
                  ...chartOptions,
                  indexAxis: "y",
                  plugins: { legend: { display: false } },
                }}
                data={{
                  labels: topCompanies.map((item) => item.name),
                  datasets: [
                    {
                      label: "Disbursed",
                      data: topCompanies.map((item) => item.disbursed),
                      backgroundColor: ["#2563eb", "#38bdf8", "#10b981", "#f59e0b", "#8b5cf6", "#ea580c", "#06b6d4", "#64748b"],
                      borderRadius: 8,
                    },
                  ],
                }}
              />
            ) : (
              <p className="py-20 text-center text-sm text-slate-500">Onboard a company to see ranking.</p>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
