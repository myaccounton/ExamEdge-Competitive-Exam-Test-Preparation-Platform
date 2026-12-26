import { AnalyticsBoundary } from "./AnalyticsBoundary";
import React from "react";
import { Card, CardBody } from "../ui/Card";
import {
  LineChart,
  Line,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer
} from "recharts";

const CHART_COLORS = ["#0ea5e9", "#10b981", "#f59e0b", "#ef4444", "#8b5cf6", "#ec4899", "#14b8a6"];

export default React.memo(function PerformanceCharts({ scoreTrend, subjectAccuracyChart, pieData }) {
  return (
    <>
      <Card className="shadow-lg rounded-2xl border border-slate-100 hover:shadow-xl transition-shadow duration-300">
        <CardBody className="p-6">
          <div className="text-lg font-semibold text-slate-900 mb-1">Score trend</div>
          <p className="text-xs text-slate-500 mb-4">Percentage of maximum marks by completion date</p>
          <AnalyticsBoundary>
            <div className="w-full h-[320px]">
              {scoreTrend.length ? (
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={scoreTrend} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                    <defs>
                      <linearGradient id="scoreStroke" x1="0" y1="0" x2="1" y2="0">
                        <stop offset="0%" stopColor="#0ea5e9" />
                        <stop offset="100%" stopColor="#6366f1" />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="date" tick={{ fontSize: 11 }} stroke="#94a3b8" />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} stroke="#94a3b8" />
                    <Tooltip
                      contentStyle={{ background: "var(--surface)", color: "var(--ink)", borderRadius: 12, border: "none", boxShadow: "0 10px 25px rgb(0 0 0 / 0.12)" }}
                      formatter={(v) => [`${v}%`, "Score"]}
                    />
                    <Line
                      type="monotone"
                      dataKey="score"
                      stroke="url(#scoreStroke)"
                      strokeWidth={3}
                      dot={{ r: 4, strokeWidth: 2, fill: "#fff" }}
                      activeDot={{ r: 7 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-[320px] flex items-center justify-center text-slate-400 text-sm">No trend data</div>
              )}
            </div>
          </AnalyticsBoundary>
        </CardBody>
      </Card>

      <Card className="shadow-lg rounded-2xl border border-slate-100 hover:shadow-xl transition-shadow duration-300">
        <CardBody className="p-6">
          <div className="text-lg font-semibold text-slate-900 mb-1">Subject accuracy</div>
          <p className="text-xs text-slate-500 mb-4">Correct ÷ attempted × 100 per subject</p>
          <AnalyticsBoundary>
            <div className="w-full h-[320px]">
              {subjectAccuracyChart.length ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={subjectAccuracyChart} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                    <XAxis dataKey="subject" tick={{ fontSize: 11 }} stroke="#94a3b8" />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} stroke="#94a3b8" />
                    <Tooltip
                      cursor={{ fill: "rgba(14, 165, 233, 0.06)" }}
                      contentStyle={{ background: "var(--surface)", color: "var(--ink)", borderRadius: 12, border: "none", boxShadow: "0 10px 25px rgb(0 0 0 / 0.12)" }}
                    />
                    <Bar dataKey="accuracy" fill="#10b981" radius={[8, 8, 0, 0]} maxBarSize={48} />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-[320px] flex items-center justify-center text-slate-400 text-sm">No subject breakdown</div>
              )}
            </div>
          </AnalyticsBoundary>
        </CardBody>
      </Card>


      <Card className="shadow-lg rounded-2xl border border-slate-100 hover:shadow-xl transition-shadow duration-300">
        <CardBody className="p-6">
          <div className="text-lg font-semibold text-slate-900 mb-1">Subject distribution</div>
          <p className="text-xs text-slate-500 mb-4">Share of attempted questions by subject</p>
          <AnalyticsBoundary>
            <div className="w-full h-[340px]">
              {pieData.length ? (
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={pieData}
                      cx="50%"
                      cy="50%"
                      innerRadius={70}
                      outerRadius={110}
                      paddingAngle={3}
                      dataKey="value"
                      nameKey="name"
                      stroke="#fff"
                      strokeWidth={2}
                    >
                      {pieData.map((_, index) => (
                        <Cell key={`cell-${index}`} fill={CHART_COLORS[index % CHART_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(value, _n, props) => [
                        `${value} questions (${props.payload.percent}%)`,
                        props.payload.name
                      ]}
                      contentStyle={{ background: "var(--surface)", color: "var(--ink)", borderRadius: 12, border: "none", boxShadow: "0 10px 25px rgb(0 0 0 / 0.12)" }}
                    />
                    <Legend verticalAlign="bottom" />
                  </PieChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-[340px] flex items-center justify-center text-slate-400 text-sm">No distribution data</div>
              )}
            </div>
          </AnalyticsBoundary>
        </CardBody>
      </Card>
    </>
  );
});
