import { describe, expect, it } from "vitest";
import {
  companyDealValue,
  crmActivityStats,
  crmCompanyStats,
  crmContactStats,
  crmPipelineStats,
  filterCrmByProjectAndRange,
  formatCrmCurrency,
} from "@/lib/selectors";
import type { CrmActivity, CrmCompany, CrmContact, CrmDeal } from "@/lib/types";

const nowIso = new Date().toISOString();
const oldIso = new Date(Date.now() - 45 * 86400_000).toISOString();

const deals: CrmDeal[] = [
  {
    id: "d1",
    title: "Enterprise Integration",
    kind: "deal",
    stage: "in_progress",
    value: 250000,
    currency: "INR",
    companyId: "c1",
    contactId: "cnt1",
    projectId: "p-termjobs",
    assigneeId: "u-1",
    reporterId: "u-1",
    followUpDate: "2026-11-15",
    priority: "high",
    source: "Inbound",
    notes: "",
    closedAt: null,
    createdAt: nowIso,
  },
  {
    id: "d2",
    title: "Platform Onboarding",
    kind: "deal",
    stage: "closed_won",
    value: 200000,
    currency: "INR",
    companyId: "c1",
    contactId: "cnt1",
    projectId: "p-termjobs",
    assigneeId: "u-1",
    reporterId: "u-1",
    followUpDate: "2026-11-12",
    priority: "medium",
    source: "Referral",
    notes: "",
    closedAt: nowIso,
    createdAt: nowIso,
  },
  {
    id: "d3",
    title: "Model Serving Pilot",
    kind: "lead",
    stage: "new_lead",
    value: 150000,
    currency: "INR",
    companyId: "c2",
    contactId: "cnt2",
    projectId: "p-ai",
    assigneeId: "u-2",
    reporterId: "u-1",
    followUpDate: "2026-11-20",
    priority: "urgent",
    source: "Outbound",
    notes: "",
    closedAt: null,
    createdAt: oldIso,
  },
];

const companies: CrmCompany[] = [
  {
    id: "c1",
    name: "Alpha Labs",
    industry: "IT Services",
    companySize: "51-200",
    website: "",
    projectId: "p-termjobs",
    ownerId: "u-1",
    primaryContactId: "cnt1",
    onboardingStatus: "onboarded",
    onboardingProgress: 100,
    onboardingChecklist: [],
    notes: "",
    lastActivityAt: nowIso,
    createdBy: "u-1",
    createdAt: nowIso,
  },
  {
    id: "c2",
    name: "Beta Systems",
    industry: "AI",
    companySize: "11-50",
    website: "",
    projectId: "p-ai",
    ownerId: "u-2",
    primaryContactId: "cnt2",
    onboardingStatus: "in_progress",
    onboardingProgress: 40,
    onboardingChecklist: [],
    notes: "",
    lastActivityAt: oldIso,
    createdBy: "u-1",
    createdAt: oldIso,
  },
];

const contacts: CrmContact[] = [
  {
    id: "cnt1",
    name: "Riya Sharma",
    companyId: "c1",
    projectId: "p-termjobs",
    designation: "HR Head",
    email: "riya@alpha.test",
    phone: "+91 9000000001",
    status: "customer",
    ownerId: "u-1",
    lastContactedAt: nowIso,
    notes: "",
    createdBy: "u-1",
    createdAt: nowIso,
  },
  {
    id: "cnt2",
    name: "Karan Patel",
    companyId: "c2",
    projectId: "p-ai",
    designation: "CTO",
    email: "karan@beta.test",
    phone: "+91 9000000002",
    status: "nurturing",
    ownerId: "u-2",
    lastContactedAt: null,
    notes: "",
    createdBy: "u-1",
    createdAt: oldIso,
  },
];

const activities: CrmActivity[] = [
  {
    id: "a1",
    type: "call",
    title: "Discovery call",
    description: "",
    projectId: "p-termjobs",
    companyId: "c1",
    contactId: "cnt1",
    dealId: "d1",
    ownerId: "u-1",
    activityAt: nowIso,
    dueDate: null,
    reminderAt: null,
    isReminder: false,
    completed: true,
    completedAt: nowIso,
    outcome: "Qualified",
    createdAt: nowIso,
  },
  {
    id: "a2",
    type: "follow_up",
    title: "Send proposal deck",
    description: "",
    projectId: "p-ai",
    companyId: "c2",
    contactId: "cnt2",
    dealId: "d3",
    ownerId: "u-2",
    activityAt: nowIso,
    dueDate: nowIso,
    reminderAt: nowIso,
    isReminder: true,
    completed: false,
    completedAt: null,
    outcome: "",
    createdAt: nowIso,
  },
];

describe("CRM selectors", () => {
  it("filters CRM items by project and date range", () => {
    expect(filterCrmByProjectAndRange(deals, "p-termjobs", "30d")).toHaveLength(2);
    expect(filterCrmByProjectAndRange(deals, "p-ai", "30d")).toHaveLength(0);
    expect(filterCrmByProjectAndRange(deals, "p-ai", "all")).toHaveLength(1);
    expect(filterCrmByProjectAndRange(deals, "all", "all")).toHaveLength(3);
  });

  it("computes pipeline KPIs and company deal totals accurately", () => {
    const kpi = crmPipelineStats(deals);
    expect(kpi.totalDeals).toBe(3);
    expect(kpi.openDeals).toBe(2);
    expect(kpi.wonDeals).toBe(1);
    expect(kpi.pipelineValue).toBe(400000);
    expect(kpi.wonValue).toBe(200000);
    expect(kpi.winRate).toBe(100); // 1 won out of 1 closed deal
    expect(companyDealValue("c1", deals, "p-termjobs")).toBe(450000);
    expect(formatCrmCurrency(2450000, "INR")).toContain("24,50,000");
  });

  it("computes company, contact, and activity KPIs", () => {
    expect(crmCompanyStats(companies)).toEqual({
      totalCompanies: 2,
      onboarded: 1,
      inPipeline: 1,
      conversion: 50,
    });
    expect(crmContactStats(contacts)).toEqual({
      totalContacts: 2,
      activeContacts: 1,
      contacted30d: 1,
      responseRate: 50,
    });
    const actStats = crmActivityStats(activities);
    expect(actStats.total).toBe(2);
    expect(actStats.calls).toBe(1);
    expect(actStats.followUps).toBe(1);
    expect(actStats.completed).toBe(1);
    expect(actStats.openReminders).toBe(1);
  });
});

